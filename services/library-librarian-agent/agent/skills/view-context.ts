import { defineDynamic, defineSkill } from 'eve/skills';
import { buildLibraryContextNote, parseLibraryContext, type IncomingLibraryContext } from '../lib/view-context.js';

// The channel's onMessage (agent/channels/eve.ts) turns the request's
// clientContext: { libraryContext } into a readable note that eve shows the model on every
// model call of that turn. eve labels client-supplied context "Client context:", so when a
// caller sends libraryContext without going through onMessage's rewrite, recover it here.
function fromClientContextMessages(messages: readonly unknown[]): IncomingLibraryContext | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i] as { role?: string; content?: unknown };
    if (message?.role !== 'user') continue;
    const texts =
      typeof message.content === 'string'
        ? [message.content]
        : Array.isArray(message.content)
          ? message.content
              .map(part =>
                part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
                  ? (part as { text: string }).text
                  : '',
              )
              .filter(Boolean)
          : [];
    for (const text of texts) {
      const marker = text.indexOf('Client context:');
      if (marker === -1 || !text.includes('libraryContext')) continue;
      const parsed = parseLibraryContext(text.slice(marker + 'Client context:'.length).trim());
      if (parsed) return parsed;
    }
  }
  return null;
}

export default defineDynamic(async ctx => {
  let lc: IncomingLibraryContext | null = null;
  try {
    lc = fromClientContextMessages(await ctx.messages());
  } catch {
    lc = null;
  }
  if (!lc) return null;

  const found = lc;
  const note = await ctx.memo(`library.view-context.${JSON.stringify(found)}`, () => buildLibraryContextNote(found));
  return defineSkill({
    description: 'Active visitor page, view, filters, and open record context in the Acuity Open Library.',
    content: note,
  });
});
