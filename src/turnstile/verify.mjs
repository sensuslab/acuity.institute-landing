// Cloudflare Turnstile server-side verification. Every failure path denies.
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const HUMAN_CHECK_FAILED = 'We couldn’t confirm you’re human. Please try again.';

export function clientIp(req) {
  const value = req.headers['cf-connecting-ip'];
  const ip = typeof value === 'string' ? value.trim() : '';
  return ip && ip.length <= 64 ? ip : undefined;
}

// Diagnostics only: never log the token, the secret, or the visitor IP.
function logFailure(expectedAction, reason, details = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(details)) {
    if (value === undefined || value === null) continue;
    safe[key] = Array.isArray(value)
      ? value.slice(0, 10).map(v => String(v).slice(0, 64))
      : String(value).slice(0, 120);
  }
  console.warn(`[turnstile] verification failed for ${expectedAction}: ${reason}`, JSON.stringify(safe));
}

export async function verifyTurnstile(token, expectedAction, remoteIp) {
  const secret = (process.env.TURNSTILE_SECRET || '').trim();
  const hostnames = new Set((process.env.TURNSTILE_HOSTNAMES || '')
    .split(',').map(hostname => hostname.trim().toLowerCase()).filter(Boolean));
  if (!secret) { logFailure(expectedAction, 'TURNSTILE_SECRET is not configured'); return false; }
  if (hostnames.size === 0) { logFailure(expectedAction, 'TURNSTILE_HOSTNAMES is not configured'); return false; }
  if (typeof token !== 'string' || token.length === 0) { logFailure(expectedAction, 'no Turnstile token supplied'); return false; }
  if (token.length > 2048) { logFailure(expectedAction, 'Turnstile token too long', { length: token.length }); return false; }
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    const response = await fetch(SITEVERIFY, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      logFailure(expectedAction, 'siteverify HTTP error', { status: response.status });
      return false;
    }
    const result = await response.json();
    if (result?.success !== true) {
      logFailure(expectedAction, 'siteverify rejected the token', { errorCodes: result?.['error-codes'] });
      return false;
    }
    if (result.action !== expectedAction) {
      logFailure(expectedAction, 'action mismatch', { action: result.action ?? '(none)', errorCodes: result?.['error-codes'] });
      return false;
    }
    const hostname = String(result.hostname || '').toLowerCase();
    if (!hostnames.has(hostname)) {
      logFailure(expectedAction, 'hostname not allowed', { hostname });
      return false;
    }
    return true;
  } catch (err) {
    logFailure(expectedAction, 'siteverify request failed', { error: err instanceof Error ? err.name : 'unknown' });
    return false;
  }
}
