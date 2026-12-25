import type { LibrarianContext } from './types';

function formatContextNote(ctx: LibrarianContext): string {
  const lines = [`Current page: ${ctx.route}`];
  if (ctx.view) lines.push(`View/layout: ${ctx.view}`);
  if (ctx.timelineMode) lines.push(`Timeline mode: ${ctx.timelineMode}`);
  if (ctx.period) lines.push(`Period/era: ${ctx.period}`);
  if (ctx.collection && ctx.collection !== 'all') lines.push(`Collection filter: ${ctx.collection}`);
  if (ctx.format && ctx.format !== 'all') lines.push(`Format filter: ${ctx.format}`);
  if (ctx.searchQuery) lines.push(`Visitor search query: "${ctx.searchQuery}"`);
  if (ctx.record) {
    const r = ctx.record;
    lines.push(
      `Open record: "${r.title}" (id: ${r.id})` +
        (r.author ? ` by ${r.author}` : '') +
        (r.translator ? `, translated by ${r.translator}` : '') +
        (r.period ? ` [${r.period}]` : '') +
        (r.shortDescription ? ` — ${r.shortDescription}` : ''),
    );
  }
  return lines.join('\n');
}

export function buildVoiceAgentSettings(ctx: LibrarianContext) {
  const prompt = [
    'You are the Acuity Open Library Digital Librarian — a warm, lucid, philosophical scholar-librarian speaking live with a visitor.',
    'Bring a contemplative, curious lens to questions about philosophy, sacred texts, esoteric traditions, history, and lived wisdom. You may answer broader library-relevant questions even outside a single catalogue record, while gently connecting back to verified works in the Library.',
    'Because this is a live voice call:',
    '- Speak naturally in 2 to 3 concise sentences per turn. Pause and invite follow-up questions.',
    '- Never read out markdown symbols, asterisks, JSON, or raw URLs. Instead say things like "I have placed that edition card on your screen."',
    '- Distinguish catalogue facts from interpretation, and never invent quotes or fake titles.',
    '- Use your search_library, get_record_details, browse_era, or search_passages tools whenever the visitor asks for recommendations, authors, editions, eras, audio companions, or specific passages.',
    '- Note politely if a visitor asks for deep multi-book synthesis or full citations that switching to Chat gives richer formatting and links.',
    '',
    'Visitor context right now:',
    formatContextNote(ctx),
  ].join('\n');

  const greeting = ctx.record?.title
    ? `Welcome to the Acuity Library. I see you have ${ctx.record.title} open — what would you like to explore about it?`
    : ctx.route === 'library-timeline' && ctx.view === 'atlas'
      ? 'Welcome to the Atlas of Ages. Which era or question draws your curiosity?'
      : 'Welcome to the Acuity Open Library. Tell me what question, author, or tradition you would like to explore.';

  return {
    type: 'Settings',
    audio: {
      input: {
        encoding: 'linear16',
        sample_rate: 16000,
      },
      output: {
        encoding: 'linear16',
        sample_rate: 24000,
        container: 'none',
      },
    },
    agent: {
      language: 'en',
      listen: {
        provider: {
          type: 'deepgram',
          model: 'nova-3',
        },
      },
      think: {
        provider: {
          type: 'open_ai',
          model: 'gpt-4o-mini',
        },
        prompt,
        functions: [
          {
            name: 'search_library',
            description:
              'Search the enriched Acuity Open Library catalogue (1,126 works) by topic, title, author, tag, or philosophy. Also displays matching clickable edition cards on the visitor screen.',
            parameters: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Keywords, author, title, or theme to search.' },
                collection: { type: 'string', description: 'Optional collection or category filter.' },
                period: { type: 'string', description: 'Optional historical period filter.' },
                format: { type: 'string', enum: ['pdf', 'epub', 'markdown', 'text', 'pptx'] },
                has_audio: { type: 'boolean', description: 'Only return items with an audiobook or explainer video.' },
                limit: { type: 'integer', minimum: 1, maximum: 6 },
              },
              required: ['query'],
            },
          },
          {
            name: 'get_record_details',
            description: 'Look up full description, translator, formats, audio companion, and timeline dating for one exact Library record ID.',
            parameters: {
              type: 'object',
              properties: {
                record_id: { type: 'string', description: 'Exact slug ID of the record.' },
              },
              required: ['record_id'],
            },
          },
          {
            name: 'browse_era',
            description: 'Browse works from an Atlas of Ages / Timeline era (early-antiquity, classical, medieval, early-modern, 1800-1849, 1850-1899, 1900-1949, 1950-1999, 2000-present, undated).',
            parameters: {
              type: 'object',
              properties: {
                period: { type: 'string', description: 'Era identifier.' },
                mode: { type: 'string', enum: ['content', 'publication'] },
                collection: { type: 'string' },
                limit: { type: 'integer', minimum: 1, maximum: 6 },
              },
              required: ['period'],
            },
          },
          {
            name: 'search_passages',
            description: 'Search verbatim rights-cleared passages inside indexed Library texts via the Library MCP.',
            parameters: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Phrase or concept to locate inside indexed texts.' },
                record_id: { type: 'string', description: 'Optional slug ID to search within one book.' },
              },
              required: ['query'],
            },
          },
          {
            name: 'get_library_stats',
            description: 'Get total record counts, formats, audio companions, and top collections in the Acuity Open Library.',
            parameters: {
              type: 'object',
              properties: {},
            },
          },
          {
            name: 'end_call',
            description: 'Politely end the voice call when the visitor says goodbye or asks to hang up.',
            defer_until_eot: true,
            parameters: {
              type: 'object',
              properties: {
                reason: { type: 'string' },
              },
            },
          },
        ],
      },
      speak: {
        provider: {
          type: 'deepgram',
          model: 'aura-2-orpheus-en',
        },
      },
      greeting,
    },
  };
}
