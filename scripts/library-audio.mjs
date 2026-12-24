const PLAYABLE_TYPES = new Set(['audiobook_single', 'audiobook_playlist', 'explainer_overview']);
const NON_PLAYABLE_TYPES = new Set(['none_found', 'not_applicable_presentation']);
const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,}$/;
const CHAPTER_RE = /(?:^|\s\|\s)(\d+)\.\s*(.*?)\s*\((https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11}))\)(?=\s\|\s|$)/g;

const cleanText = value => String(value ?? '').replace(/[\s\u00a0]+/g, ' ').trim();

/** Parse RFC 4180 CSV text into an array of row arrays. */
export function parseCsv(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // Ignore CR before LF.
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('Unterminated quoted CSV field');
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => r.length > 1 || r[0] !== '');
}

/** Validate a YouTube watch or playlist URL and extract its canonical ID. */
export function parseYoutubeMedia(mediaType, rawUrl) {
  if (!PLAYABLE_TYPES.has(mediaType)) {
    throw new Error(`Unsupported playable media_type: ${mediaType}`);
  }
  const trimmed = String(rawUrl ?? '').trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid YouTube URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'https:' || !YOUTUBE_HOSTS.has(parsed.hostname)) {
    throw new Error(`URL must be an HTTPS YouTube URL: ${trimmed}`);
  }

  if (mediaType === 'audiobook_playlist') {
    const playlistId = parsed.searchParams.get('list') || '';
    if (!PLAYLIST_ID_RE.test(playlistId)) {
      throw new Error(`Invalid YouTube playlist ID in URL: ${trimmed}`);
    }
    return { youtubeUrl: trimmed, playlistId };
  }

  const videoId = parsed.hostname === 'youtu.be'
    ? parsed.pathname.slice(1).split('/')[0]
    : (parsed.searchParams.get('v') || '');
  if (!VIDEO_ID_RE.test(videoId)) {
    throw new Error(`Invalid YouTube video ID in URL: ${trimmed}`);
  }
  return { youtubeUrl: trimmed, videoId };
}

/** Parse pipe-delimited numbered playlist chapters without splitting on pipes inside titles. */
export function parsePlaylistChapters(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return [];
  const chapters = [];
  CHAPTER_RE.lastIndex = 0;
  let match;
  while ((match = CHAPTER_RE.exec(input)) !== null) {
    const index = Number(match[1]);
    const rawTitle = cleanText(match[2]);
    const title = !rawTitle || /^none$/i.test(rawTitle) ? `Part ${index}` : rawTitle;
    const videoId = match[4];
    chapters.push({ index, title, videoId });
  }
  return chapters;
}

/** Enrich compiled library records with validated YouTube audiobook / explainer metadata. */
export function attachLibraryAudio({ books, csvText }) {
  const rows = parseCsv(csvText);
  if (rows.length < 2) return books.map(book => ({ ...book }));

  const header = rows[0].map(col => col.trim());
  if (!header.includes('id') || !header.includes('media_type') || !header.includes('youtube_url')) {
    throw new Error('Audio CSV is missing required columns (id, media_type, youtube_url)');
  }

  const bookById = new Map(books.map(book => [book.id, book]));
  const seenIds = new Set();
  const audioById = new Map();

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
    const cells = rows[rowIndex];
    if (cells.length !== header.length) {
      throw new Error(`Audio CSV row ${rowIndex + 1} has ${cells.length} columns; expected ${header.length}`);
    }
    const row = Object.fromEntries(header.map((key, idx) => [key, cells[idx] ?? '']));
    const id = row.id.trim();
    if (!id) throw new Error(`Audio CSV row ${rowIndex + 1} is missing an id`);
    if (seenIds.has(id)) throw new Error(`Duplicate audio CSV id: ${id}`);
    seenIds.add(id);

    const mediaType = row.media_type.trim();
    if (!PLAYABLE_TYPES.has(mediaType) && !NON_PLAYABLE_TYPES.has(mediaType)) {
      throw new Error(`${id}: unknown media_type "${mediaType}"`);
    }

    if (NON_PLAYABLE_TYPES.has(mediaType)) {
      if (row.youtube_url.trim()) {
        throw new Error(`${id}: ${mediaType} record must not carry a youtube_url`);
      }
      continue;
    }

    const target = bookById.get(id);
    if (!target) throw new Error(`${id}: unknown library record in audio CSV`);
    if (target.kind === 'presentation') {
      throw new Error(`${id}: presentations cannot carry external audio companion entries`);
    }

    const { youtubeUrl, videoId, playlistId } = parseYoutubeMedia(mediaType, row.youtube_url);
    const title = cleanText(row.youtube_title);
    const channel = cleanText(row.channel);
    if (!title) throw new Error(`${id}: missing youtube_title`);
    if (!channel) throw new Error(`${id}: missing channel`);

    const duration = cleanText(row.duration);
    const parsedCount = Number(row.playlist_video_count);
    const playlistCount = mediaType === 'audiobook_playlist' && Number.isSafeInteger(parsedCount) && parsedCount > 0
      ? parsedCount
      : undefined;
    const chapters = mediaType === 'audiobook_playlist' ? parsePlaylistChapters(row.playlist_chapters) : [];
    const confidence = row.match_confidence?.trim();
    const notes = cleanText(row.notes);

    audioById.set(id, {
      mediaType,
      youtubeUrl,
      ...(videoId ? { videoId } : {}),
      ...(playlistId ? { playlistId } : {}),
      title,
      channel,
      ...(duration ? { duration } : {}),
      ...(playlistCount ? { playlistCount } : {}),
      ...(chapters.length ? { chapters } : {}),
      ...(confidence === 'high' || confidence === 'medium' || confidence === 'low' ? { matchConfidence: confidence } : {}),
      ...(notes ? { notes } : {}),
    });
  }

  return books.map(book => {
    const audio = audioById.get(book.id);
    return audio ? { ...book, audio } : { ...book };
  });
}

const PENDING_SHA_RE = /^[a-f0-9]{64}$/;

function csvRowsAsObjects(csvText, label) {
  const rows = parseCsv(csvText);
  if (!rows.length) return { header: [], records: [] };
  const header = rows[0].map(col => col.trim());
  const records = rows.slice(1).map((cells, index) => {
    if (cells.length !== header.length) {
      throw new Error(`${label} row ${index + 2} has ${cells.length} columns; expected ${header.length}`);
    }
    return Object.fromEntries(header.map((key, idx) => [key, cells[idx] ?? '']));
  });
  return { header, records };
}

function serializeCsvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Stage audio companions for Library records that an ingestion release has not added yet.
 *
 * `content/library-audio-pending.csv` uses the `content/library-audio.csv` columns plus a
 * `source_sha256` column. Every pending row is validated on every build, but a row is only
 * merged into the curated audio CSV (in memory, never written back) once its `id` exists in
 * the compiled catalogue, so the build stays green before and after an ingestion release.
 * When the record exists, one of its asset SHA-256 values must match `source_sha256`, and a
 * curated row for the same id is an error.
 */
export function mergePendingLibraryAudio({ books, csvText, pendingCsvText }) {
  const pending = csvRowsAsObjects(pendingCsvText, 'Pending audio CSV');
  if (!pending.records.length) return { csvText, applied: [], waiting: [] };
  for (const column of ['id', 'source_sha256', 'media_type', 'youtube_url']) {
    if (!pending.header.includes(column)) throw new Error(`Pending audio CSV is missing required column ${column}`);
  }
  const curated = csvRowsAsObjects(csvText, 'Audio CSV');
  const curatedIds = new Set(curated.records.map(row => row.id.trim()));
  const bookById = new Map(books.map(book => [book.id, book]));
  const seen = new Set();
  const applied = [];
  const waiting = [];

  for (const row of pending.records) {
    const id = row.id.trim();
    if (!id) throw new Error('Pending audio CSV row is missing an id');
    if (seen.has(id)) throw new Error(`Duplicate pending audio CSV id: ${id}`);
    seen.add(id);
    const sha = row.source_sha256.trim().toLowerCase();
    if (!PENDING_SHA_RE.test(sha)) throw new Error(`${id}: invalid source_sha256 in pending audio CSV`);

    const mediaType = row.media_type.trim();
    if (!PLAYABLE_TYPES.has(mediaType) && !NON_PLAYABLE_TYPES.has(mediaType)) {
      throw new Error(`${id}: unknown media_type "${mediaType}"`);
    }
    if (NON_PLAYABLE_TYPES.has(mediaType)) {
      if (row.youtube_url.trim()) throw new Error(`${id}: ${mediaType} record must not carry a youtube_url`);
    } else {
      parseYoutubeMedia(mediaType, row.youtube_url);
      if (!cleanText(row.youtube_title)) throw new Error(`${id}: missing youtube_title`);
      if (!cleanText(row.channel)) throw new Error(`${id}: missing channel`);
    }

    const target = bookById.get(id);
    if (!target) {
      waiting.push(id);
      continue;
    }
    if (curatedIds.has(id)) throw new Error(`${id}: pending audio row duplicates a curated audio CSV row`);
    const assetShas = (target.assets || []).map(asset => String(asset.sha256 || '').toLowerCase());
    if (!assetShas.includes(sha)) throw new Error(`${id}: pending audio source_sha256 does not match the Library record assets`);
    applied.push(row);
  }

  if (!applied.length) return { csvText, applied: [], waiting };
  const appended = applied.map(row => curated.header.map(col => serializeCsvCell(row[col] ?? '')).join(','));
  const base = csvText.replace(/(\r?\n)*$/, '');
  const eol = csvText.includes('\r\n') ? '\r\n' : '\n';
  return { csvText: [base, ...appended].join(eol) + eol, applied: applied.map(row => row.id.trim()), waiting };
}
