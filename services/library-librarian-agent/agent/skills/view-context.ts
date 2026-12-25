import { defineDynamic, defineSkill } from 'eve/skills';
import { fetchLibraryJson } from '../lib/api.js';

type IncomingLibraryContext = {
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

export default defineDynamic(async ctx => {
  const meta = (ctx.session as unknown as { metadata?: { libraryContext?: IncomingLibraryContext } })?.metadata;
  const lc = meta?.libraryContext;
  if (!lc) return null;

  const lines: string[] = [
    `Active Library surface: ${lc.route || 'library-browse'}`,
  ];
  if (lc.url) lines.push(`URL: ${lc.url}`);
  if (lc.view) lines.push(`View/layout: ${lc.view}`);
  if (lc.timelineMode) lines.push(`Timeline mode: ${lc.timelineMode}`);
  if (lc.period) lines.push(`Period/era: ${lc.period}`);
  if (lc.collection) lines.push(`Collection filter: ${lc.collection}`);
  if (lc.format) lines.push(`Format filter: ${lc.format}`);
  if (lc.searchQuery) lines.push(`Search query: "${lc.searchQuery}"`);

  if (lc.record?.id) {
    const recId = lc.record.id;
    // Wrap network lookup in ctx.memo so it runs once per turn, not before every model call.
    const enriched = await ctx.memo(`library.record.${recId}`, async () => {
      try {
        return await fetchLibraryJson<{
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
        }>(`/api/librarian/record/${encodeURIComponent(recId)}`);
      } catch {
        return null;
      }
    });

    if (enriched) {
      lines.push(
        '',
        `Open record details:`,
        `- Title: ${enriched.title} (${enriched.id})`,
        enriched.author ? `- Author: ${enriched.author}` : '',
        enriched.translator ? `- Translator: ${enriched.translator}` : '',
        enriched.period ? `- Period: ${enriched.period}` : '',
        enriched.collection ? `- Collection: ${enriched.collection}` : '',
        enriched.formats?.length ? `- Formats: ${enriched.formats.join(', ')}` : '',
        enriched.hasAudio ? `- Audio/explainer companion: available` : '',
        enriched.ttsUrl ? `- Spoken synopsis MP3: available` : '',
        enriched.description ? `- Description: ${enriched.description.slice(0, 600)}` : '',
      );
    } else if (lc.record.title) {
      lines.push(
        '',
        `Open record: "${lc.record.title}" (${lc.record.id})` +
          (lc.record.author ? ` by ${lc.record.author}` : ''),
      );
    }
  }

  return defineSkill({
    description: 'Active visitor page, view, filters, and open record context in the Acuity Open Library.',
    content: lines.filter(Boolean).join('\n'),
  });
});
