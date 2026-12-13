// Cloudflare Turnstile server-side verification. Every failure path denies.
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const HUMAN_CHECK_FAILED = 'We couldn’t confirm you’re human. Please try again.';

export function clientIp(req) {
  const value = req.headers['cf-connecting-ip'];
  const ip = typeof value === 'string' ? value.trim() : '';
  return ip && ip.length <= 64 ? ip : undefined;
}

export async function verifyTurnstile(token, expectedAction, remoteIp) {
  const secret = (process.env.TURNSTILE_SECRET || '').trim();
  const hostnames = new Set((process.env.TURNSTILE_HOSTNAMES || '')
    .split(',').map(hostname => hostname.trim().toLowerCase()).filter(Boolean));
  if (!secret || hostnames.size === 0 || typeof token !== 'string' || token.length === 0 || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    const response = await fetch(SITEVERIFY, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return false;
    const result = await response.json();
    return result?.success === true
      && result.action === expectedAction
      && hostnames.has(String(result.hostname || '').toLowerCase());
  } catch {
    return false;
  }
}
