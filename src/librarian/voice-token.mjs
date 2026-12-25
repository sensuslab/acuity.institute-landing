import { clientIp, HUMAN_CHECK_FAILED, verifyTurnstile } from '../turnstile/verify.mjs';
import { createRateLimiter, isAllowedOrigin, requestClientKey, sendJson, setCorsHeaders } from './api.mjs';

const GRANT_URL = 'https://api.deepgram.com/v1/auth/grant';
const MAX_CALL_SECONDS = Number(process.env.VOICE_MAX_CALL_SECONDS) || 300; // 5-minute max call
const IDLE_DISCONNECT_SECONDS = Number(process.env.VOICE_IDLE_SECONDS) || 60;
const DAILY_SESSIONS_CAP = Number(process.env.VOICE_DAILY_SESSIONS_CAP) || 200;

const checkBurst = createRateLimiter({ maxPerWindow: 4, windowMs: 10 * 60_000 });
let budgetDay = '';
let dailySessions = 0;

function readJson(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else reject(Object.assign(new Error('Request too large'), { status: 413 }));
    });
    req.on('end', () => {
      if (size > limit) return;
      if (!chunks.length) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function checkDailyCap() {
  const today = new Date().toISOString().slice(0, 10);
  if (budgetDay !== today) {
    budgetDay = today;
    dailySessions = 0;
  }
  if (dailySessions >= DAILY_SESSIONS_CAP) return false;
  dailySessions += 1;
  return true;
}

export async function handleVoiceToken(req, res) {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' }, { cacheControl: 'no-store' });
    return;
  }
  if (!isAllowedOrigin(req)) {
    sendJson(res, 403, { error: 'Origin not allowed' }, { cacheControl: 'no-store' });
    return;
  }

  const apiKey = (process.env.DEEPGRAM_API_KEY || '').trim();
  if (!apiKey) {
    sendJson(res, 503, { error: 'Voice librarian is not configured yet.' }, { cacheControl: 'no-store' });
    return;
  }

  const client = requestClientKey(req);
  if (!checkBurst(client)) {
    sendJson(res, 429, { error: 'Too many voice sessions started. Please try again in a few minutes.' }, { cacheControl: 'no-store' });
    return;
  }

  let body;
  try { body = await readJson(req); }
  catch (err) {
    sendJson(res, err.status || 400, { error: err.message || 'Invalid request' }, { cacheControl: 'no-store' });
    return;
  }

  const skipTurnstileDev = process.env.NODE_ENV !== 'production' && process.env.LIBRARIAN_ALLOW_LOCAL_DEV === '1';
  if (!skipTurnstileDev) {
    const ok = await verifyTurnstile(body?.turnstile, 'librarian_voice', clientIp(req));
    if (!ok) {
      sendJson(res, 403, { error: HUMAN_CHECK_FAILED }, { cacheControl: 'no-store' });
      return;
    }
  }

  if (!checkDailyCap()) {
    sendJson(res, 503, { error: 'Daily voice capacity reached. Please use text chat instead.' }, { cacheControl: 'no-store' });
    return;
  }

  try {
    const upstream = await fetch(GRANT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl_seconds: 30 }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!upstream.ok) {
      sendJson(res, 502, { error: 'Unable to open a voice session right now.' }, { cacheControl: 'no-store' });
      return;
    }
    const grant = await upstream.json();
    sendJson(
      res,
      200,
      {
        accessToken: grant.access_token,
        expiresIn: grant.expires_in ?? 30,
        maxCallSeconds: MAX_CALL_SECONDS,
        idleDisconnectSeconds: IDLE_DISCONNECT_SECONDS,
      },
      { cacheControl: 'no-store' },
    );
  } catch {
    sendJson(res, 502, { error: 'Unable to reach voice service.' }, { cacheControl: 'no-store' });
  }
}
