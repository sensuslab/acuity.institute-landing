import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { fetchLibraryJson } from '../lib/api.js';

export default defineTool({
  description:
    'Browse works in an Atlas of Ages / Library Timeline era (early-antiquity, classical, medieval, early-modern, 1800-1849, 1850-1899, 1900-1949, 1950-1999, 2000-present, undated).',
  inputSchema: z.object({
    period: z.string().max(40),
    mode: z.enum(['content', 'publication']).optional(),
    collection: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(12).optional(),
  }),
  async execute({ period, mode, collection, limit }) {
    const qs = new URLSearchParams({ period });
    if (mode) qs.set('mode', mode);
    if (collection) qs.set('collection', collection);
    qs.set('limit', String(limit ?? 8));
    return fetchLibraryJson(`/api/librarian/era?${qs.toString()}`);
  },
});
