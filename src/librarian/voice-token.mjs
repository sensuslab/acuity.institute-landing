import { clientIp, HUMAN_CHECK_FAILED, verifyTurnstile } from '../turnstile/verify.mjs';
import { createRateLimiter, isAllowedOrigin, requestClientKey, sendJson, setCorsHeaders } from './api.mjs';

const GRANT_URL = 'https://api.deepgram.com/v1/auth/grant';
const MAX_CALL_SECONDS = Number(process.env.VOICE_MAX_CALL_SECONDS) || 300; // 5-minute max call
const IDLE_DISCONNECT_SECONDS = Number(process.env.VOICE_IDLE_SECONDS) || 60;
const DAILY_SESSIONS_CAP = Number(process.env.VOICE_DAILY_SESSIONS_CAP) || 200;

const SESSION_WINDOW_MS = 10 * 60_000;
const MAX_SESSIONS_PER_WINDOW = Math.max(1, Number(process.env.VOICE_SESSIONS_PER_WINDOW) || 10);
const checkRequestFlood = createRateLimiter({ maxPerWindow: 40, windowMs: SESSION_WINDOW_MS });

// Per-IP count of voice-token requests that passed the human check, per 10-minute window.
const sessionStarts = new Map();
function sessionEntry(key, now) {
  const entry = sessionStarts.get(key);
  if (!entry || now - entry.start >= SESSION_WINDOW_MS) return null;
  return entry;
}
function sessionQuotaExceeded(key) {
  if (sessionStarts.size > 5000) {
    const now = Date.now();
    for (const [k, v] of sessionStarts) if (now - v.start >= SESSION_WINDOW_MS) sessionStarts.delete(k);
  }
  const entry = sessionEntry(key, Date.now());
  return Boolean(entry && entry.count >= MAX_SESSIONS_PER_WINDOW);
}
function recordSessionStart(key) {
  const now = Date.now();
  let entry = sessionEntry(key, now);
  if (!entry) {
    entry = { start: now, count: 0 };
    sessionStarts.set(key, entry);
  }
  if (entry.count >= MAX_SESSIONS_PER_WINDOW) return false;
  entry.count += 1;
  return true;
}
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
  // Coarse flood guard for every request (including failed human checks). The voice-session
  // quota below is only consumed by requests that pass the human check.
  if (!checkRequestFlood(client)) {
    sendJson(res, 429, { error: 'Too many voice requests. Please try again in a few minutes.' }, { cacheControl: 'no-store' });
    return;
  }

  let body;
  try { body = await readJson(req); }
  catch (err) {
    sendJson(res, err.status || 400, { error: err.message || 'Invalid request' }, { cacheControl: 'no-store' });
    return;
  }

  // Check the quota without consuming it, so a visitor who is rate limited is told so
  // before their single-use Turnstile token is spent.
  if (sessionQuotaExceeded(client)) {
    sendJson(res, 429, { error: 'Too many voice sessions started. Please try again in a few minutes.' }, { cacheControl: 'no-store' });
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

  // Only requests that passed the human check count toward the per-IP voice-session quota.
  if (!recordSessionStart(client)) {
    sendJson(res, 429, { error: 'Too many voice sessions started. Please try again in a few minutes.' }, { cacheControl: 'no-store' });
    return;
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
      // Keep diagnostics useful on Railway without logging tokens or response bodies.
      console.warn('[librarian] Deepgram grant declined, HTTP', upstream.status);
      sendJson(res, 502, { error: 'Unable to open a voice session right now.' }, { cacheControl: 'no-store' });
      return;
    }
    const grant = await upstream.json();
    if (typeof grant?.access_token !== 'string' || !grant.access_token.trim()) {
      console.warn('[librarian] Deepgram returned no grant token');
      sendJson(res, 502, { error: 'Unable to open a voice session right now.' }, { cacheControl: 'no-store' });
      return;
    }
    sendJson(
      res,
      200,
      {
        accessToken: grant.access_token,
        models: {
          tts: process.env.VOICE_TTS_MODEL?.trim() || undefined,
          llm: process.env.VOICE_LLM_MODEL?.trim() || undefined,
        },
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
