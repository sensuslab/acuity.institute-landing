import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://acuity.institute';

function readJson(filePath, fallback) {
  return fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : fallback;
}

/**
 * Compile a lightweight SQLite FTS5 mirror of the enriched Library catalogue
 * for sub-5ms REST queries (Deepgram Voice Agent function calling & eve tools).
 */
export function buildLibrarySql({ root, outPath }) {
  const cataloguePath = path.join(root, 'src/data/libraryCatalogue.json');
  const books = readJson(cataloguePath, []);
  if (!Array.isArray(books) || books.length === 0) {
    throw new Error(`No library records found in ${cataloguePath}`);
  }

  const release = readJson(path.join(root, 'public/library/release.json'), {}).release || '';
  const ttsManifest = readJson(path.join(root, 'content/library-tts.json'), { items: {} });
  const ttsItems = ttsManifest?.items || {};

  const researchList = [
    ...readJson(path.join(root, 'src/data/libraryTimelineAtlas.json'), []),
    ...readJson(path.join(root, 'src/data/libraryTimelineEditions.json'), []),
  ];
  const researchById = new Map(researchList.map(item => [item.id, item]));

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}`;
  if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath);

  const db = new DatabaseSync(tmpPath);
  try {
    db.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE records (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL DEFAULT '',
        translator TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT '',
        period TEXT NOT NULL DEFAULT '',
        collection TEXT NOT NULL DEFAULT '',
        category_key TEXT NOT NULL DEFAULT '',
        category_label TEXT NOT NULL DEFAULT '',
        tradition TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'book',
        description TEXT NOT NULL DEFAULT '',
        short_description TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        rights_status TEXT NOT NULL DEFAULT '',
        mcp_use TEXT NOT NULL DEFAULT '',
        has_pdf INTEGER NOT NULL DEFAULT 0,
        has_epub INTEGER NOT NULL DEFAULT 0,
        has_markdown INTEGER NOT NULL DEFAULT 0,
        has_text INTEGER NOT NULL DEFAULT 0,
        has_pptx INTEGER NOT NULL DEFAULT 0,
        has_audio INTEGER NOT NULL DEFAULT 0,
        audio_media_type TEXT NOT NULL DEFAULT '',
        audio_youtube_url TEXT NOT NULL DEFAULT '',
        audio_duration TEXT NOT NULL DEFAULT '',
        tts_url TEXT NOT NULL DEFAULT '',
        overview_ids_json TEXT NOT NULL DEFAULT '[]',
        related_edition_ids_json TEXT NOT NULL DEFAULT '[]',
        timeline_pub_start INTEGER,
        timeline_pub_label TEXT NOT NULL DEFAULT '',
        timeline_content_start INTEGER,
        timeline_content_label TEXT NOT NULL DEFAULT '',
        timeline_status TEXT NOT NULL DEFAULT '',
        page_url TEXT NOT NULL DEFAULT '',
        catalogue_release TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX idx_records_collection ON records(collection);
      CREATE INDEX idx_records_period ON records(period);
      CREATE INDEX idx_records_kind ON records(kind);
      CREATE INDEX idx_records_pub_start ON records(timeline_pub_start);
      CREATE INDEX idx_records_content_start ON records(timeline_content_start);

      CREATE VIRTUAL TABLE records_fts USING fts5(
        id UNINDEXED,
        title,
        subtitle,
        author,
        translator,
        tags,
        collection,
        category_label,
        tradition,
        period,
        short_description,
        description,
        tokenize='unicode61 remove_diacritics 2'
      );

      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const insertRecord = db.prepare(`
      INSERT INTO records (
        id, title, subtitle, author, translator, language, period, collection,
        category_key, category_label, tradition, kind, description, short_description,
        tags_json, rights_status, mcp_use,
        has_pdf, has_epub, has_markdown, has_text, has_pptx,
        has_audio, audio_media_type, audio_youtube_url, audio_duration,
        tts_url, overview_ids_json, related_edition_ids_json,
        timeline_pub_start, timeline_pub_label, timeline_content_start, timeline_content_label,
        timeline_status, page_url, catalogue_release
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?
      )
    `);

    const insertFts = db.prepare(`
      INSERT INTO records_fts (
        id, title, subtitle, author, translator, tags,
        collection, category_label, tradition, period, short_description, description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    db.exec('BEGIN');
    for (const book of books) {
      const meta = book.sourceMetadata || {};
      const rights = book.rightsMetadata || meta.rights || {};
      const research = researchById.get(book.id);
      const audio = book.audio;
      const tags = Array.isArray(book.tags) ? book.tags.map(String) : [];
      const ttsUrl = book.ttsUrl || ttsItems[book.id]?.url || '';
      const overviewIds = Array.isArray(book.overviews) ? book.overviews.map(o => o.id) : [];
      const relatedIds = Array.isArray(book.relatedEditionIds) ? book.relatedEditionIds : [];

      const pubStart = Number.isFinite(research?.publication?.start) ? Math.trunc(research.publication.start) : null;
      const contentStart = Number.isFinite(research?.content?.start) ? Math.trunc(research.content.start) : null;

      insertRecord.run(
        book.id,
        book.title || '',
        book.subtitle || '',
        book.author || '',
        book.translator || '',
        book.language || '',
        book.period || '',
        book.collection || '',
        book.categoryKey || '',
        book.categoryLabel || '',
        meta.tradition || '',
        book.kind || 'book',
        book.description || '',
        book.shortDescription || '',
        JSON.stringify(tags),
        rights.status || '',
        rights.mcp_use || '',
        book.pdf ? 1 : 0,
        book.epub ? 1 : 0,
        book.markdown ? 1 : 0,
        book.text ? 1 : 0,
        book.pptx ? 1 : 0,
        audio ? 1 : 0,
        audio?.mediaType || '',
        audio?.youtubeUrl || '',
        audio?.duration || '',
        ttsUrl,
        JSON.stringify(overviewIds),
        JSON.stringify(relatedIds),
        pubStart,
        research?.publication?.label || '',
        contentStart,
        research?.content?.label || '',
        research?.status || '',
        `${ORIGIN}/library/${book.id}/`,
        release,
      );

      insertFts.run(
        book.id,
        book.title || '',
        book.subtitle || '',
        book.author || '',
        book.translator || '',
        tags.join(' '),
        book.collection || '',
        book.categoryLabel || '',
        meta.tradition || '',
        book.period || '',
        book.shortDescription || '',
        book.description || '',
      );
    }

    const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
    insertMeta.run('release', release);
    insertMeta.run('record_count', String(books.length));
    insertMeta.run('built_at', new Date().toISOString());
    db.exec('COMMIT');

    const countRow = db.prepare('SELECT COUNT(*) AS n FROM records').get();
    if (Number(countRow?.n) !== books.length) {
      throw new Error(`SQLite mirror count mismatch: got ${countRow?.n}, expected ${books.length}`);
    }
  } finally {
    db.close();
  }

  fs.renameSync(tmpPath, outPath);
  return { count: books.length, release, outPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const outPath = process.env.LIBRARY_SQLITE_PATH || path.join(root, 'data/catalogue.sqlite');
  const result = buildLibrarySql({ root, outPath });
  console.log(`Built Library SQLite FTS5 mirror: ${result.count} records -> ${path.relative(root, result.outPath)} (release: ${result.release || 'local'})`);
}
