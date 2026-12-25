import { fetchLibraryJson } from './api.js';

export type IncomingLibraryContext = {
  route?: string;
  url?: string;
  view?: string;
  timelineMode?: string;
  period?: string;
  collection?: string;
  format?: string;
  searchQuery?: string;
  record?: {
    id?: string;
    title?: string;
    author?: string;
    translator?: string;
    period?: string;
    collection?: string;
    shortDescription?: string;
  };
};

type EnrichedRecord = {
  id: string;
  title: string;
  author?: string;
  translator?: string;
  period?: string;
  collection?: string;
  description?: string;
  formats?: string[];
  hasAudio?: boolean;
  ttsUrl?: string;
};

const RECORD_ID_RE = /^[a-z0-9][a-z0-9-]{0,159}$/;

function str(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed || undefined;
}

/**
 * Read the Library page context from a request's clientContext.
 * Accepts the chat proxy's { libraryContext: {...} } object, a bare context object,
 * a JSON string, or an array of entries. Keeps only known string fields.
 */
export function parseLibraryContext(clientContext: unknown): IncomingLibraryContext | null {
  let raw: unknown = clientContext;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const found = parseLibraryContext(entry);
      if (found) return found;
    }
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const outer = raw as Record<string, unknown>;
  const inner =
    outer.libraryContext && typeof outer.libraryContext === 'object' ? outer.libraryContext : outer;
  if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return null;
  const src = inner as Record<string, unknown>;

  const lc: IncomingLibraryContext = {
    route: str(src.route, 60),
    url: str(src.url, 400),
    view: str(src.view, 40),
    timelineMode: str(src.timelineMode, 30),
    period: str(src.period, 100),
    collection: str(src.collection, 100),
    format: str(src.format, 30),
    searchQuery: str(src.searchQuery, 200),
  };
  if (src.record && typeof src.record === 'object' && !Array.isArray(src.record)) {
    const rec = src.record as Record<string, unknown>;
    lc.record = {
      id: str(rec.id, 160),
      title: str(rec.title, 240),
      author: str(rec.author, 160),
      translator: str(rec.translator, 160),
      period: str(rec.period, 100),
      collection: str(rec.collection, 100),
      shortDescription: str(rec.shortDescription, 400),
    };
  }
  const hasAny =
    Object.entries(lc).some(([key, value]) => key !== 'record' && Boolean(value)) ||
    Boolean(lc.record && Object.values(lc.record).some(Boolean));
  return hasAny ? lc : null;
}

async function lookupRecord(recId: string): Promise<EnrichedRecord | null> {
  try {
    return await fetchLibraryJson<EnrichedRecord>(`/api/librarian/record/${encodeURIComponent(recId)}`);
  } catch {
    return null;
  }
}

/** Build the Library page-context note the model sees for this turn. */
export async function buildLibraryContextNote(lc: IncomingLibraryContext): Promise<string> {
  const lines: string[] = [
    'Active Library page context for this turn (what the visitor is viewing in the Acuity Open Library):',
    `Active Library surface: ${lc.route || 'library-browse'}`,
  ];
  if (lc.url) lines.push(`URL: ${lc.url}`);
  if (lc.view) lines.push(`View/layout: ${lc.view}`);
  if (lc.timelineMode) lines.push(`Timeline mode: ${lc.timelineMode}`);
  if (lc.period) lines.push(`Period/era: ${lc.period}`);
  if (lc.collection) lines.push(`Collection filter: ${lc.collection}`);
  if (lc.format) lines.push(`Format filter: ${lc.format}`);
  if (lc.searchQuery) lines.push(`Search query: "${lc.searchQuery}"`);

  const rec = lc.record;
  let enrichedShown = false;
  if (rec?.id && RECORD_ID_RE.test(rec.id)) {
    const enriched = await lookupRecord(rec.id);
    if (enriched) {
      enrichedShown = true;
      lines.push(
        '',
        'Open record details:',
        `- Title: ${enriched.title} (${enriched.id})`,
        enriched.author ? `- Author: ${enriched.author}` : '',
        enriched.translator ? `- Translator: ${enriched.translator}` : '',
        enriched.period ? `- Period: ${enriched.period}` : '',
        enriched.collection ? `- Collection: ${enriched.collection}` : '',
        enriched.formats?.length ? `- Formats: ${enriched.formats.join(', ')}` : '',
        enriched.hasAudio ? '- Audio/explainer companion: available' : '',
        enriched.ttsUrl ? '- Spoken synopsis MP3: available' : '',
        enriched.description ? `- Description: ${enriched.description.slice(0, 600)}` : '',
      );
    }
  }
  if (rec?.title && !enrichedShown) {
    lines.push(
      '',
      `Open record: "${rec.title}"${rec.id ? ` (${rec.id})` : ''}` + (rec.author ? ` by ${rec.author}` : ''),
    );
    if (rec.shortDescription) lines.push(`- Summary: ${rec.shortDescription}`);
  }

  return lines.filter(Boolean).join('\n');
}
