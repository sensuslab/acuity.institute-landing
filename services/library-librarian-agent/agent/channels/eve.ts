import crypto from 'node:crypto';
import { defaultEveAuth, eveChannel } from 'eve/channels/eve';
import { localDev, type AuthFn } from 'eve/channels/auth';
import { buildLibraryContextNote, parseLibraryContext } from '../lib/view-context.js';

// eve passes the Request itself to a custom AuthFn (see node_modules/eve/docs/guides/auth-and-route-protection.md).
const proxyServiceAuth: AuthFn<Request> = async request => {
  const expected = (process.env.LIBRARIAN_AGENT_SECRET || '').trim();
  const provided = (request.headers.get('x-acuity-librarian-secret') || '').trim();
  if (!expected || !provided) return null;

  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (!crypto.timingSafeEqual(a, b)) return null;

  return {
    authenticator: 'acuity-landing-proxy',
    principalId: 'acuity-landing-proxy',
    principalType: 'service',
    issuer: 'acuity.institute',
    attributes: {
      surface: 'library-web',
    },
  };
};

export default eveChannel({
  auth: [proxyServiceAuth, localDev()],
  // The chat proxy sends the visitor's Library page context as clientContext: { libraryContext }.
  // Turn it into a readable note (plus enriched record details) that every model call in the turn sees.
  // clientContext applies to one turn only, so the proxy sends it with every message.
  async onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    const libraryContext = parseLibraryContext(ctx.eve.clientContext);
    if (!libraryContext) return { auth };
    const note = await buildLibraryContextNote(libraryContext);
    return { auth, clientContext: [note] };
  },
});
