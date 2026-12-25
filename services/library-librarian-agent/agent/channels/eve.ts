import crypto from 'node:crypto';
import { eveChannel } from 'eve/channels/eve';
import { localDev, type AuthFn } from 'eve/channels/auth';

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
});
