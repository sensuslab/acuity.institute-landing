import { parseCsv } from './library-audio.mjs';

const ORIGIN = 'https://acuity.institute';
const CURATOR_NOTICE = 'Acuity.Institute acts as curator and claims no ownership, copyright or licensing authority over the source material. Retain original credits and licence notices.';
const REPOSITORY_RIGHTS_NOTICE = `The Library curates editions from the Internet Archive and similar open-access repositories. This edition is available for personal use and download. Sharing and redistribution are subject to the original source terms. ${CURATOR_NOTICE}`;
const CONTRIBUTOR_RIGHTS_NOTICE = `This contributor-supplied edition is available for personal use and download. Sharing and redistribution are subject to the contributor’s terms and any applicable third-party rights. ${CURATOR_NOTICE}`;
const SUPERSEDED_RIGHTS_NOTICE = "From the curator's private collection. Publication rights for this edition are to be confirmed before public release.";

/** Apply the Library's curation policy where an edition has no structured rights statement. */
export function applyLibraryRightsDefaults(books) {
  for (const book of books) {
    const rights = book.rightsMetadata ?? book.sourceMetadata?.rights;
    if (rights?.status) {
      book.rightsMetadata ??= rights;
      continue;
    }

    const contributorSupplied = book.author === 'Acuity Institute' || book.author === 'Ethan James Farrell';
    const notice = contributorSupplied ? CONTRIBUTOR_RIGHTS_NOTICE : REPOSITORY_RIGHTS_NOTICE;
    if (book.rights === SUPERSEDED_RIGHTS_NOTICE) book.rights = notice;
    const editionNote = rights?.notes || book.rights;
    book.rightsMetadata = {
      personal_use: 'allowed',
      download: 'allowed',
      redistribution: 'subject_to_source_terms',
      ...rights,
      status: contributorSupplied ? 'contributor_terms_apply' : 'source_terms_apply',
      notes: editionNote && editionNote !== notice ? `${notice} ${editionNote}` : notice,
    };
  }
}

/** Scope the curator's MCP policy to the reviewed record and exact public files. */
export function applyLibraryMcpAccess(books, assets) {
  const approved = new Map(assets.filter(a => a.mcpUse === 'personal_use' &&
    a.visibility === 'public' && a.status === 'verified').map(a => [a.sha256, a.recordIds]));
  for (const book of books) {
    for (const record of [book, ...(book.overviews || [])]) {
      const rights = record.rightsMetadata ?? {};
      if (rights.full_text && rights.full_text !== 'allowed') continue;
      if (rights.mcp_use || !record.assets?.length) continue;
      if (record.assets.every(a => approved.get(a.sha256)?.includes(record.id))) {
        record.rightsMetadata = { ...rights, mcp_use: 'personal_use' };
      }
    }
  }
}

export const MANIFEST_COLUMNS = [
  'id', 'title', 'subtitle', 'author', 'translator', 'language', 'period', 'collection',
  'category', 'category_key', 'kind', 'order', 'pages', 'direction', 'primary_format',
  'tags', 'rights', 'source_url', 'source_id', 'page_url', 'reader_url',
  'has_pdf', 'has_epub', 'has_markdown', 'has_text', 'has_pptx',
  'pdf_url', 'epub_url', 'markdown_url', 'text_url', 'pptx_url',
  'pdf_bytes', 'pdf_sha256', 'epub_bytes', 'epub_sha256',
  'markdown_bytes', 'markdown_sha256', 'text_bytes', 'text_sha256',
  'pptx_bytes', 'pptx_sha256',
  'overview_ids', 'overview_pdf_url', 'overview_pptx_url',
  'edition_note', 'description', 'short_description',
  'atlas_source_id', 'source_metadata_id', 'tradition', 'text_status',
  'publication_year', 'source_path', 'upstream_commit', 'source_body_sha256',
  'rights_status', 'rights_jurisdiction', 'license_url', 'training_use',
  'full_text_use', 'mcp_use', 'rights_notes', 'trademark_status', 'trademark_marks',
  'related_edition_ids', 'original_filename', 'catalogue_release',
  'has_audio', 'audio_media_type', 'audio_youtube_url', 'audio_title',
  'audio_channel', 'audio_duration', 'audio_playlist_count',
  'timeline_publication_start', 'timeline_publication_label',
  'timeline_content_start', 'timeline_content_label', 'timeline_status',
];

/** Escape a single cell according to RFC 4180 CSV rules. */
export function formatCsvCell(value) {
  if (value === undefined || value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Extract preserved `original_filename` values by record ID from an existing manifest CSV. */
function readOriginalFilenames(existingCsvText) {
  const filenames = new Map();
  if (!existingCsvText) return filenames;
  const rows = parseCsv(existingCsvText);
  if (rows.length < 2) return filenames;
  const header = rows[0].map(col => col.trim());
  const idIdx = header.indexOf('id');
  const fileIdx = header.indexOf('original_filename');
  if (idIdx < 0 || fileIdx < 0) return filenames;
  for (let i = 1; i < rows.length; i++) {
    const id = (rows[i][idIdx] || '').trim();
    const filename = (rows[i][fileIdx] || '').trim();
    if (id && filename) filenames.set(id, filename);
  }
  return filenames;
}

/** Build the master `content/library-manifest.csv` covering assets, overviews, audio, and timeline dating. */
export function buildLibraryManifestCsv({ books, researchById = new Map(), existingCsvText = '', release = '' }) {
  const originalFilenames = readOriginalFilenames(existingCsvText);
  const lines = [MANIFEST_COLUMNS.join(',')];

  for (const book of books) {
    const assetsByFormat = new Map((book.assets || []).map(asset => [asset.format, asset]));
    const overviews = book.overviews || [];
    const meta = book.sourceMetadata || {};
    const provenance = meta.provenance || {};
    const rights = book.rightsMetadata || meta.rights || {};
    const trademark = book.trademark || meta.trademark || {};
    const research = researchById.get(book.id);
    const audio = book.audio;

    const row = {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle || '',
      author: book.author || '',
      translator: book.translator || '',
      language: book.language || '',
      period: book.period || '',
      collection: book.collection || '',
      category: book.categoryLabel || '',
      category_key: book.categoryKey || '',
      kind: book.kind || '',
      order: book.order ?? '',
      pages: book.pages ?? '',
      direction: book.direction || '',
      primary_format: book.primaryFormat || '',
      tags: Array.isArray(book.tags) ? book.tags.join(' | ') : '',
      rights: book.rights || '',
      source_url: book.sourceUrl || '',
      source_id: book.sourceId ?? '',
      page_url: `${ORIGIN}/library/${book.id}/`,
      reader_url: `${ORIGIN}/library/?book=${book.id}`,
      has_pdf: String(Boolean(book.pdf)),
      has_epub: String(Boolean(book.epub)),
      has_markdown: String(Boolean(book.markdown)),
      has_text: String(Boolean(book.text)),
      has_pptx: String(Boolean(book.pptx)),
      pdf_url: book.pdf || '',
      epub_url: book.epub || '',
      markdown_url: book.markdown || '',
      text_url: book.text || '',
      pptx_url: book.pptx || '',
      pdf_bytes: assetsByFormat.get('pdf')?.bytes ?? '',
      pdf_sha256: assetsByFormat.get('pdf')?.sha256 ?? '',
      epub_bytes: assetsByFormat.get('epub')?.bytes ?? '',
      epub_sha256: assetsByFormat.get('epub')?.sha256 ?? '',
      markdown_bytes: assetsByFormat.get('markdown')?.bytes ?? '',
      markdown_sha256: assetsByFormat.get('markdown')?.sha256 ?? '',
      text_bytes: assetsByFormat.get('text')?.bytes ?? '',
      text_sha256: assetsByFormat.get('text')?.sha256 ?? '',
      pptx_bytes: assetsByFormat.get('pptx')?.bytes ?? '',
      pptx_sha256: assetsByFormat.get('pptx')?.sha256 ?? '',
      overview_ids: overviews.map(o => o.id).join(' | '),
      overview_pdf_url: overviews.map(o => o.pdf).filter(Boolean).join(' | '),
      overview_pptx_url: overviews.map(o => o.pptx).filter(Boolean).join(' | '),
      edition_note: book.editionNote || '',
      description: book.description || '',
      short_description: book.shortDescription || '',
      atlas_source_id: book.atlasSourceId || '',
      source_metadata_id: meta.id || '',
      tradition: meta.tradition || '',
      text_status: meta.text_status || '',
      publication_year: provenance.publication_year ?? '',
      source_path: book.sourcePath || '',
      upstream_commit: book.upstreamCommit || '',
      source_body_sha256: book.sourceBodySha256 || '',
      rights_status: rights.status || '',
      rights_jurisdiction: rights.jurisdiction || '',
      license_url: rights.license_url || '',
      training_use: rights.training_use || '',
      full_text_use: rights.full_text || '',
      mcp_use: rights.mcp_use || '',
      rights_notes: rights.notes || '',
      trademark_status: trademark.status || '',
      trademark_marks: Array.isArray(trademark.marks) ? trademark.marks.join(' | ') : '',
      related_edition_ids: Array.isArray(book.relatedEditionIds) ? book.relatedEditionIds.join(' | ') : '',
      original_filename: originalFilenames.get(book.id) || '',
      catalogue_release: release || '',
      has_audio: String(Boolean(audio)),
      audio_media_type: audio?.mediaType || '',
      audio_youtube_url: audio?.youtubeUrl || '',
      audio_title: audio?.title || '',
      audio_channel: audio?.channel || '',
      audio_duration: audio?.duration || '',
      audio_playlist_count: audio?.playlistCount ?? '',
      timeline_publication_start: research?.publication?.start ?? '',
      timeline_publication_label: research?.publication?.label || '',
      timeline_content_start: research?.content?.start ?? '',
      timeline_content_label: research?.content?.label || '',
      timeline_status: research?.status || '',
    };

    lines.push(MANIFEST_COLUMNS.map(col => formatCsvCell(row[col])).join(','));
  }

  return lines.join('\n') + '\n';
}
