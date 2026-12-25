import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { fetchLibraryJson } from '../lib/api.js';

export default defineTool({
  description:
    'Search the enriched Acuity Open Library SQLite FTS5 mirror (tags, full descriptions, short descriptions, audio companions, spoken synopsis TTS availability, and Atlas of Ages timeline dates).',
  inputSchema: z.object({
    query: z.string().max(240).describe('Keywords, title, author, tag, or theme.'),
    collection: z.string().max(100).optional(),
    period: z.string().max(100).optional(),
    tradition: z.string().max(100).optional(),
    format: z.enum(['pdf', 'epub', 'markdown', 'text', 'pptx']).optional(),
    has_audio: z.boolean().optional(),
    limit: z.number().int().min(1).max(12).optional(),
  }),
  async execute(input) {
    const qs = new URLSearchParams();
    if (input.query) qs.set('q', input.query);
    if (input.collection) qs.set('collection', input.collection);
    if (input.period) qs.set('period', input.period);
    if (input.tradition) qs.set('tradition', input.tradition);
    if (input.format) qs.set('format', input.format);
    if (input.has_audio) qs.set('has_audio', 'true');
    qs.set('limit', String(input.limit ?? 6));
    return fetchLibraryJson(`/api/librarian/search?${qs.toString()}`);
  },
});
