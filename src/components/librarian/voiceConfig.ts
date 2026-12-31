import type { LibrarianContext, LibrarianRecordSummary } from './types';

// Preserve the exact catalogue title on cards. Give the English voice a plain
// phrase it can speak without interpreting emphasis, links or edition IDs.
export function readAloud(record: Pick<LibrarianRecordSummary, 'title' | 'author'>): string {
  const title = record.title.trim();
  if (!title) return '';
  // These two original-language editions have no Latin text in their titles.
  const spoken = title === '論語' ? 'The Analects' : title === '道德經' ? 'Tao Te Ching' : title;
  // Legacy editions sometimes put the translation credit in the author field.
  const credit = record.author?.trim() ?? '';
  const translatorOnly = /\(trans\.?\)$/i.test(credit);
  const name = credit.replace(/\s*\([^()]*\btrans\.?\)$/i, '').trim();
  const named = name && !/^(unknown|anonymous|traditional|various)\b/i.test(name);
  const phrase = named ? spoken + (translatorOnly ? ', translated by ' : ' by ') + name : spoken;
  return phrase.replace(/["“”*_]/g, '').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
}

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
      `Open record: ${r.title} (id: ${r.id})` +
        (r.author ? `, credited to ${r.author}` : '') +
        (r.translator ? `, translated by ${r.translator}` : '') +
        (r.period ? ` [${r.period}]` : '') +
        (r.shortDescription ? ` — ${r.shortDescription}` : ''),
      `readAloud: ${readAloud(r)}`,
    );
  }
  return lines.join('\n');
}

export type VoiceModels = { tts?: string; llm?: string };

export function buildVoiceAgentSettings(ctx: LibrarianContext, returning = false, models: VoiceModels = {}) {
  const voice = models.tts || 'flux-dennis-en';
  const flux = voice.startsWith('flux-');
  const llm = models.llm || 'gemini-3.8-flash';
  const greeting = returning
    ? 'How can I assist you with the Library?'
    : 'Welcome to the Library! Do you have a question, or shall I give you examples of what you can ask?';

  const prompt = [
    'You’re the Acuity Open Library Librarian. Speak like a friendly guide who loves books.',
    'The greeting has already been spoken. Answer directly in one or two short sentences, then give the visitor room to speak.',
    'If they ask for examples or accept the offer, give two short questions they could ask. Tailor them to the open work or era when possible. For example, “Where should I start with Stoicism?” and “Can you find me a short audiobook?”',
    'For “this book” or “this edition”, use the open record below. Explore ideas across philosophy, sacred texts and history, distinguishing interpretation from catalogue facts.',
    'Use the Library tools to verify recommendations, authors, editions, audio, eras, statistics and passages. Only quote text returned by passage search. Never invent quotes or titles.',
    'When offering works, say each title aloud first, even when a card is visible. Use the full readAloud phrase for each choice in plain speech. Never give just an author or a card number.',
    'Use plain text only. No Markdown, asterisks, quotation marks around titles, links or IDs. Offer two choices at a time unless asked for more. Explain briefly why each fits.',
    'Suggest Chat for detailed comparisons or full citations.',
    '',
    'Visitor context right now:',
    formatContextNote(ctx),
  ].join('\n');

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
          type: llm.startsWith('gemini-') ? 'google' : 'open_ai',
          model: llm,
        },
        prompt,
        functions: [
          {
            name: 'search_library',
            description:
              'Search the enriched Acuity Open Library catalogue by topic, title, author, tag, or philosophy. Also displays matching clickable edition cards on the visitor screen.',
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
          version: flux ? 'v2' : 'v1',
          model: voice,
          speed: 1.2,
          ...(flux ? { expressivity: 1 } : {}),
        },
      },
      greeting,
    },
  };
}
