import { Readable } from 'node:stream';
import { clientIp, HUMAN_CHECK_FAILED, verifyTurnstile } from '../turnstile/verify.mjs';
import { createRateLimiter, isAllowedOrigin, requestClientKey, sendJson, setCorsHeaders } from './api.mjs';

const AGENT_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_CHARS = 2000;

const checkSessionRate = createRateLimiter({ maxPerWindow: 20, windowMs: 10 * 60_000 });
const checkMessageRate = createRateLimiter({ maxPerWindow: 60, windowMs: 60_000 });

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
      else reject(Object.assign(new Error('Message is too long.'), { status: 413 }));
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON payload.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function sanitizeContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const pick = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const ctx = {
    route: pick(raw.route, 60),
    url: pick(raw.url, 400),
    view: pick(raw.view, 40),
    timelineMode: pick(raw.timelineMode, 30),
    period: pick(raw.period, 100),
    collection: pick(raw.collection, 100),
    format: pick(raw.format, 30),
    searchQuery: pick(raw.searchQuery, 200),
  };
  if (raw.record && typeof raw.record === 'object' && !Array.isArray(raw.record)) {
    ctx.record = {
      id: pick(raw.record.id, 160),
      title: pick(raw.record.title, 240),
      author: pick(raw.record.author, 160),
      translator: pick(raw.record.translator, 160),
      period: pick(raw.record.period, 100),
      collection: pick(raw.record.collection, 100),
      shortDescription: pick(raw.record.shortDescription, 400),
    };
  }
  return ctx;
}

function agentBaseUrl() {
  return (process.env.LIBRARIAN_AGENT_URL || '').trim().replace(/\/+$/, '');
}

function agentHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  const secret = (process.env.LIBRARIAN_AGENT_SECRET || '').trim();
  if (secret) headers['X-Acuity-Librarian-Secret'] = secret;
  return headers;
}

export async function handleChatProxy(req, res, pathname) {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }
  if (!isAllowedOrigin(req)) {
    sendJson(res, 403, { error: 'Origin not allowed' }, { cacheControl: 'no-store' });
    return;
  }

  const base = agentBaseUrl();
  if (!base) {
    sendJson(res, 503, { error: 'Digital Librarian chat agent is not configured yet.' }, { cacheControl: 'no-store' });
    return;
  }

  const client = requestClientKey(req);

  // POST /api/librarian/chat/session — create new eve session
  if (pathname === '/api/librarian/chat/session' && req.method === 'POST') {
    if (!checkSessionRate(client)) {
      sendJson(res, 429, { error: 'Too many chat sessions started. Please wait a moment.' }, { cacheControl: 'no-store' });
      return;
    }
    let body;
    try { body = await readJson(req); }
    catch (err) {
      sendJson(res, err.status || 400, { error: err.message }, { cacheControl: 'no-store' });
      return;
    }
    const skipTurnstileDev = process.env.NODE_ENV !== 'production' && process.env.LIBRARIAN_ALLOW_LOCAL_DEV === '1';
    if (!skipTurnstileDev && body?.turnstile !== undefined) {
      const ok = await verifyTurnstile(body.turnstile, 'librarian_chat', clientIp(req));
      if (!ok) {
        sendJson(res, 403, { error: HUMAN_CHECK_FAILED }, { cacheControl: 'no-store' });
        return;
      }
    }
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : '';
    if (!message) {
      sendJson(res, 400, { error: 'Message is required.' }, { cacheControl: 'no-store' });
      return;
    }
    const context = sanitizeContext(body?.context);
    try {
      const upstream = await fetch(`${base}/eve/v1/session`, {
        method: 'POST',
        headers: agentHeaders(),
        body: JSON.stringify({
          message,
          // eve forwards clientContext to every model call in the turn; metadata is not an eve field.
          ...(context ? { clientContext: { libraryContext: context } } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(text);
    } catch {
      sendJson(res, 502, { error: 'Unable to reach the Librarian service.' }, { cacheControl: 'no-store' });
    }
    return;
  }

  // POST /api/librarian/chat/session/:id — send follow-up turn
  const followMatch = /^\/api\/librarian\/chat\/session\/([^/]+)$/.exec(pathname);
  if (followMatch && req.method === 'POST') {
    const sessionId = followMatch[1];
    if (!AGENT_ID_RE.test(sessionId)) {
      sendJson(res, 400, { error: 'Invalid session ID.' }, { cacheControl: 'no-store' });
      return;
    }
    if (!checkMessageRate(client)) {
      sendJson(res, 429, { error: 'Too many messages. Please slow down slightly.' }, { cacheControl: 'no-store' });
      return;
    }
    let body;
    try { body = await readJson(req); }
    catch (err) {
      sendJson(res, err.status || 400, { error: err.message }, { cacheControl: 'no-store' });
      return;
    }
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : '';
    if (!message) {
      sendJson(res, 400, { error: 'Message is required.' }, { cacheControl: 'no-store' });
      return;
    }
    const context = sanitizeContext(body?.context);
    try {
      const upstream = await fetch(`${base}/eve/v1/session/${encodeURIComponent(sessionId)}`, {
        method: 'POST',
        headers: agentHeaders(),
        body: JSON.stringify({
          message,
          // eve forwards clientContext to every model call in the turn; metadata is not an eve field.
          ...(context ? { clientContext: { libraryContext: context } } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(text);
    } catch {
      sendJson(res, 502, { error: 'Unable to reach the Librarian service.' }, { cacheControl: 'no-store' });
    }
    return;
  }

  // GET /api/librarian/chat/session/:id/stream — NDJSON event stream
  const streamMatch = /^\/api\/librarian\/chat\/session\/([^/]+)\/stream$/.exec(pathname);
  if (streamMatch && req.method === 'GET') {
    const sessionId = streamMatch[1];
    if (!AGENT_ID_RE.test(sessionId)) {
      sendJson(res, 400, { error: 'Invalid session ID.' }, { cacheControl: 'no-store' });
      return;
    }
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      // Follow-up turns resume from the client's cursor so earlier turns are not replayed.
      const startIndex = new URL(req.url || '/', 'http://localhost').searchParams.get('startIndex');
      const cursor = startIndex !== null && /^\d{1,9}$/.test(startIndex) ? `?startIndex=${startIndex}` : '';
      const upstream = await fetch(`${base}/eve/v1/session/${encodeURIComponent(sessionId)}/stream${cursor}`, {
        method: 'GET',
        headers: agentHeaders({ Accept: 'application/x-ndjson' }),
        signal: controller.signal,
      });
      if (!upstream.ok || !upstream.body) {
        sendJson(res, upstream.status || 502, { error: 'Stream unavailable.' }, { cacheControl: 'no-store' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      });
      const stream = Readable.fromWeb(upstream.body);
      stream.on('error', () => { if (!res.destroyed) res.end(); });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) sendJson(res, 502, { error: 'Stream interrupted.' }, { cacheControl: 'no-store' });
      else if (!res.destroyed) res.end();
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' }, { cacheControl: 'no-store' });
}
