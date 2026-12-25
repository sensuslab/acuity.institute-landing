import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { fetchLibraryJson } from '../lib/api.js';

export default defineTool({
  description:
    'Retrieve complete enriched metadata for one Library record slug, including description, translator, tags, formats, YouTube audio/explainer link, spoken synopsis TTS URL, and timeline dating.',
  inputSchema: z.object({
    record_id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,159}$/),
  }),
  async execute({ record_id }) {
    return fetchLibraryJson(`/api/librarian/record/${encodeURIComponent(record_id)}`);
  },
});
