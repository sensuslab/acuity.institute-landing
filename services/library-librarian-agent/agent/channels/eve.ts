import crypto from 'node:crypto';
import { eveChannel, localDev, type AuthFn } from 'eve/channels/eve';

const proxyServiceAuth: AuthFn = async ({ request }) => {
  const expected = (process.env.LIBRARIAN_AGENT_SECRET || '').trim();
  const provided = (request.headers.get('x-acuity-librarian-secret') || '').trim();
  if (!expected || !provided) return null;

  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (!crypto.timingSafeEqual(a, b)) return null;

  return {
    principalId: 'acuity-landing-proxy',
    issuer: 'acuity.institute',
    attributes: {
      surface: 'library-web',
    },
  };
};

export default eveChannel({
  auth: [proxyServiceAuth, localDev()],
});
