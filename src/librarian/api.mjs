import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,159}$/;
const MCP_URL = process.env.LIBRARY_MCP_URL || 'https://library-mcp.acuity.institute/mcp';

const DEFAULT_ORIGINS = new Set([
  'https://acuity.institute',
  'https://www.acuity.institute',
  'https://library.acuity.institute',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8080',
]);

function allowedOrigins() {
  const configured = (process.env.LIBRARIAN_ALLOWED_ORIGINS || '')
    .split(',')
    .map(v => v.trim())
    .filter(Boolean);
  return configured.length ? new Set([...DEFAULT_ORIGINS, ...configured]) : DEFAULT_ORIGINS;
}

export function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin GET / server-to-server requests omit Origin
  return allowedOrigins().has(origin);
}

export function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins().has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
}

export function sendJson(res, status, payload, { cacheControl = 'public, max-age=60' } = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function buildFtsQuery(raw) {
  const tokens = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[a-zA-Z0-9]+/g) || [];
  if (!tokens.length) return '';
  return tokens.slice(0, 14).map(t => `"${t}"*`).join(' AND ');
}

function formatRecord(row, { full = false } = {}) {
  const formats = [];
  if (row.has_pdf) formats.push('pdf');
  if (row.has_epub) formats.push('epub');
  if (row.has_markdown) formats.push('markdown');
  if (row.has_text) formats.push('text');
  if (row.has_pptx) formats.push('pptx');

  const base = {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle || undefined,
    author: row.author || undefined,
    translator: row.translator || undefined,
    language: row.language || undefined,
    period: row.period || undefined,
    collection: row.collection || undefined,
    category: row.category_label || undefined,
    tradition: row.tradition || undefined,
    kind: row.kind,
    shortDescription: row.short_description || undefined,
    tags: JSON.parse(row.tags_json || '[]'),
    formats,
    hasAudio: Boolean(row.has_audio),
    audioMediaType: row.audio_media_type || undefined,
    audioDuration: row.audio_duration || undefined,
    ttsUrl: row.tts_url || undefined,
    pageUrl: row.page_url,
    readerUrl: `https://acuity.institute/library/?book=${encodeURIComponent(row.id)}`,
    timelinePublicationStart: row.timeline_pub_start ?? undefined,
    timelinePublicationLabel: row.timeline_pub_label || undefined,
    timelineContentStart: row.timeline_content_start ?? undefined,
    timelineContentLabel: row.timeline_content_label || undefined,
  };

  if (full) {
    base.description = row.description || '';
    base.rightsStatus = row.rights_status || undefined;
    base.mcpUse = row.mcp_use || undefined;
    base.audioYoutubeUrl = row.audio_youtube_url || undefined;
    base.overviewIds = JSON.parse(row.overview_ids_json || '[]');
    base.relatedEditionIds = JSON.parse(row.related_edition_ids_json || '[]');
    base.timelineStatus = row.timeline_status || undefined;
    base.catalogueRelease = row.catalogue_release || undefined;
  }
  return base;
}

const ERA_RANGES = {
  'early-antiquity': [null, -801],
  classical: [-800, 499],
  medieval: [500, 1499],
  'early-modern': [1500, 1799],
  '1800-1849': [1800, 1849],
  '1850-1899': [1850, 1899],
  '1900-1949': [1900, 1949],
  '1950-1999': [1950, 1999],
  '2000-present': [2000, null],
};

// Simple fixed-window in-memory rate limiter for anonymous public endpoints.
export function createRateLimiter({ maxPerWindow = 90, windowMs = 60_000 } = {}) {
  const buckets = new Map();
  let lastSweep = Date.now();
  return function check(key) {
    const now = Date.now();
    if (now - lastSweep > windowMs) {
      for (const [k, v] of buckets) {
        if (now - v.start >= windowMs) buckets.delete(k);
      }
      lastSweep = now;
    }
    let entry = buckets.get(key);
    if (!entry || now - entry.start >= windowMs) {
      entry = { start: now, count: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= maxPerWindow;
  };
}

export function requestClientKey(req) {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim().slice(0, 64);
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim().slice(0, 64);
  return req.socket?.remoteAddress || 'unknown';
}

export function createLibrarianApi(sqlitePath) {
  let db = null;
  let dbMtimeMs = -1;
  const checkSearchRate = createRateLimiter({ maxPerWindow: 90, windowMs: 60_000 });
  const checkPassageRate = createRateLimiter({ maxPerWindow: 20, windowMs: 60_000 });

  function getDb() {
    if (!fs.existsSync(sqlitePath)) return null;
    const stat = fs.statSync(sqlitePath);
    if (!db || stat.mtimeMs !== dbMtimeMs) {
      if (db) {
        try { db.close(); } catch { /* ignore */ }
      }
      db = new DatabaseSync(sqlitePath, { readOnly: true });
      dbMtimeMs = stat.mtimeMs;
    }
    return db;
  }

  function querySearch(url) {
    const database = getDb();
    if (!database) return { error: 'Catalogue index unavailable', status: 503 };

    const q = (url.searchParams.get('q') || '').trim().slice(0, 240);
    const collection = (url.searchParams.get('collection') || '').trim().slice(0, 100);
    const period = (url.searchParams.get('period') || '').trim().slice(0, 100);
    const tradition = (url.searchParams.get('tradition') || '').trim().slice(0, 100);
    const language = (url.searchParams.get('language') || '').trim().slice(0, 80);
    const kind = (url.searchParams.get('kind') || '').trim().slice(0, 30);
    const format = (url.searchParams.get('format') || '').trim().toLowerCase();
    const hasAudio = url.searchParams.get('has_audio');
    const yearMinRaw = url.searchParams.get('year_min');
    const yearMaxRaw = url.searchParams.get('year_max');
    const limit = Math.max(1, Math.min(20, Number.parseInt(url.searchParams.get('limit') || '8', 10) || 8));

    const where = [];
    const params = [];

    if (collection) {
      where.push('(LOWER(r.collection) LIKE ? OR LOWER(r.category_label) LIKE ? OR LOWER(r.category_key) LIKE ?)');
      const like = `%${collection.toLowerCase()}%`;
      params.push(like, like, like);
    }
    if (period) {
      where.push('LOWER(r.period) LIKE ?');
      params.push(`%${period.toLowerCase()}%`);
    }
    if (tradition) {
      where.push('(LOWER(r.tradition) LIKE ? OR LOWER(r.category_label) LIKE ?)');
      const like = `%${tradition.toLowerCase()}%`;
      params.push(like, like);
    }
    if (language) {
      where.push('LOWER(r.language) = ?');
      params.push(language.toLowerCase());
    }
    if (kind === 'book' || kind === 'presentation') {
      where.push('r.kind = ?');
      params.push(kind);
    }
    const formatCol = { pdf: 'r.has_pdf', epub: 'r.has_epub', markdown: 'r.has_markdown', text: 'r.has_text', pptx: 'r.has_pptx' }[format];
    if (formatCol) where.push(`${formatCol} = 1`);
    if (hasAudio === 'true' || hasAudio === '1') where.push('r.has_audio = 1');

    if (yearMinRaw !== null && /^-?\d+$/.test(yearMinRaw)) {
      where.push('r.timeline_content_start >= ?');
      params.push(Number.parseInt(yearMinRaw, 10));
    }
    if (yearMaxRaw !== null && /^-?\d+$/.test(yearMaxRaw)) {
      where.push('r.timeline_content_start <= ?');
      params.push(Number.parseInt(yearMaxRaw, 10));
    }

    const fts = buildFtsQuery(q);
    if (q && !fts) return { status: 200, data: { query: q, total: 0, records: [] } };

    let rows;
    if (fts) {
      const clause = where.length ? `AND ${where.join(' AND ')}` : '';
      const sql = `
        SELECT r.*, bm25(records_fts, 0, 10, 6, 8, 8, 7, 6, 6, 6, 5, 4, 4) AS score
        FROM records_fts
        JOIN records r ON r.id = records_fts.id
        WHERE records_fts MATCH ? ${clause}
        ORDER BY score ASC, r.title COLLATE NOCASE ASC
        LIMIT ?
      `;
      rows = database.prepare(sql).all(fts, ...params, limit);
    } else {
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const sql = `
        SELECT r.*
        FROM records r
        ${clause}
        ORDER BY r.title COLLATE NOCASE ASC
        LIMIT ?
      `;
      rows = database.prepare(sql).all(...params, limit);
    }

    return {
      status: 200,
      data: {
        query: q,
        returned: rows.length,
        records: rows.map(row => formatRecord(row)),
      },
    };
  }

  function queryRecord(id) {
    if (!SLUG_RE.test(id)) return { error: 'Invalid record ID', status: 400 };
    const database = getDb();
    if (!database) return { error: 'Catalogue index unavailable', status: 503 };
    const row = database.prepare('SELECT * FROM records WHERE id = ?').get(id);
    if (!row) return { error: 'Record not found', status: 404 };
    return { status: 200, data: formatRecord(row, { full: true }) };
  }

  function queryEra(url) {
    const database = getDb();
    if (!database) return { error: 'Catalogue index unavailable', status: 503 };
    const era = (url.searchParams.get('period') || '').trim().toLowerCase();
    const mode = url.searchParams.get('mode') === 'publication' ? 'timeline_pub_start' : 'timeline_content_start';
    const collection = (url.searchParams.get('collection') || '').trim().slice(0, 100);
    const limit = Math.max(1, Math.min(20, Number.parseInt(url.searchParams.get('limit') || '10', 10) || 10));

    const where = [];
    const params = [];

    if (era === 'undated') {
      where.push(`${mode} IS NULL`);
    } else if (ERA_RANGES[era]) {
      const [min, max] = ERA_RANGES[era];
      where.push(`${mode} IS NOT NULL`);
      if (min !== null) { where.push(`${mode} >= ?`); params.push(min); }
      if (max !== null) { where.push(`${mode} <= ?`); params.push(max); }
    } else {
      where.push(`${mode} IS NOT NULL`);
    }

    if (collection) {
      where.push('(LOWER(collection) LIKE ? OR LOWER(category_label) LIKE ?)');
      const like = `%${collection.toLowerCase()}%`;
      params.push(like, like);
    }

    const sql = `
      SELECT * FROM records
      WHERE ${where.join(' AND ')}
      ORDER BY ${mode} ASC, title COLLATE NOCASE ASC
      LIMIT ?
    `;
    const rows = database.prepare(sql).all(...params, limit);
    return {
      status: 200,
      data: {
        period: era || 'all-dated',
        mode: mode === 'timeline_pub_start' ? 'publication' : 'content',
        returned: rows.length,
        records: rows.map(row => formatRecord(row)),
      },
    };
  }

  function queryStats() {
    const database = getDb();
    if (!database) return { error: 'Catalogue index unavailable', status: 503 };
    const metaRows = database.prepare('SELECT key, value FROM meta').all();
    const meta = Object.fromEntries(metaRows.map(r => [r.key, r.value]));
    const totals = database.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN kind = 'book' THEN 1 ELSE 0 END) AS books,
        SUM(CASE WHEN kind = 'presentation' THEN 1 ELSE 0 END) AS presentations,
        SUM(has_pdf) AS pdf,
        SUM(has_epub) AS epub,
        SUM(has_audio) AS audio_companions,
        SUM(CASE WHEN tts_url != '' THEN 1 ELSE 0 END) AS tts_descriptions
      FROM records
    `).get();
    const collections = database.prepare(`
      SELECT collection, COUNT(*) AS count
      FROM records
      WHERE collection != ''
      GROUP BY collection
      ORDER BY count DESC
      LIMIT 25
    `).all();
    return { status: 200, data: { release: meta.release || '', builtAt: meta.built_at || '', totals, collections } };
  }

  async function proxyPassageSearch(url) {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 240);
    if (!q) return { error: 'Missing query q', status: 400 };
    const recordId = (url.searchParams.get('record_id') || '').trim();
    if (recordId && !SLUG_RE.test(recordId)) return { error: 'Invalid record_id', status: 400 };
    const limit = Math.max(1, Math.min(4, Number.parseInt(url.searchParams.get('limit') || '3', 10) || 3));

    const toolArgs = recordId ? { query: q, record_ids: [recordId], limit } : { query: q, limit };
    try {
      const response = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'search_passages', arguments: toolArgs },
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return { error: 'Passage search temporarily unavailable', status: 502 };
      const payload = await response.json();
      const structured = payload?.result?.structuredContent;
      if (structured) return { status: 200, data: structured };
      const text = payload?.result?.content?.[0]?.text;
      if (text) return { status: 200, data: JSON.parse(text) };
      return { status: 200, data: { passages: [] } };
    } catch {
      return { error: 'Passage search timed out', status: 504 };
    }
  }

  return async function handleLibrarianApi(req, res, pathname, url) {
    setCorsHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      sendJson(res, 405, { error: 'Method not allowed' }, { cacheControl: 'no-store' });
      return;
    }
    if (!isAllowedOrigin(req)) {
      sendJson(res, 403, { error: 'Origin not allowed' }, { cacheControl: 'no-store' });
      return;
    }

    const client = requestClientKey(req);
    if (pathname === '/api/librarian/passages') {
      if (!checkPassageRate(client)) {
        sendJson(res, 429, { error: 'Too many passage requests. Please wait a moment.' }, { cacheControl: 'no-store' });
        return;
      }
      const result = await proxyPassageSearch(url);
      sendJson(res, result.status, result.error ? { error: result.error } : result.data, { cacheControl: 'public, max-age=120' });
      return;
    }

    if (!checkSearchRate(client)) {
      sendJson(res, 429, { error: 'Too many catalogue requests. Please wait a moment.' }, { cacheControl: 'no-store' });
      return;
    }

    let result;
    if (pathname === '/api/librarian/search') {
      result = querySearch(url);
    } else if (pathname === '/api/librarian/era') {
      result = queryEra(url);
    } else if (pathname === '/api/librarian/stats') {
      result = queryStats();
    } else if (pathname.startsWith('/api/librarian/record/')) {
      const id = pathname.slice('/api/librarian/record/'.length).replace(/\/$/, '');
      result = queryRecord(id);
    } else {
      result = { error: 'Not found', status: 404 };
    }

    sendJson(res, result.status, result.error ? { error: result.error } : result.data);
  };
}
