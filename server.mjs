import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleFeedback } from './src/feedback/intake.mjs';
import { handleEnquiry } from './src/enquiry/intake.mjs';
import { createLibrarianApi } from './src/librarian/api.mjs';
import { handleVoiceToken } from './src/librarian/voice-token.mjs';
import { handleChatProxy } from './src/librarian/chat-proxy.mjs';
import { blogConfig, createLatestHandler, isBlogPath, NOINDEX_ROBOTS, proxyToGhost } from './server-blog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const DIST = path.join(__dirname, 'dist');
const SQLITE_PATH = process.env.LIBRARY_SQLITE_PATH || path.join(__dirname, 'data/catalogue.sqlite');
const handleLibrarianApi = createLibrarianApi(SQLITE_PATH);
const libraryRedirects = new Map(Object.entries(fs.existsSync(path.join(DIST, 'library/redirects.json')) ? JSON.parse(fs.readFileSync(path.join(DIST, 'library/redirects.json'), 'utf8')) : {}).map(([source, target]) => [decodeURIComponent(source), target]));
const SHORTS_DIR = process.env.SHORTS_DIR || '/data/shorts';
const BLOG = blogConfig();
const handleLatestPosts = createLatestHandler(BLOG);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.epub': 'application/epub+zip', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.wasm': 'application/wasm',
};

const COMPRESSIBLE_EXT = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.xml', '.txt', '.wasm',
]);
const LONG_ASSET_PREFIXES = [
  '/pdfjs/', '/tools/icons/', '/library/pwa/', '/library/timeline-art/',
  '/images/', '/media/', '/apps/', '/agent/', '/tools/screenshots/',
];

const MAX_CACHE_ENTRY_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_BYTES = 48 * 1024 * 1024;
const fileCache = new Map();
let cacheBytes = 0;

function cacheGet(key, mtimeMs) {
  const entry = fileCache.get(key);
  if (!entry) return null;
  if (entry.mtimeMs !== mtimeMs) {
    cacheBytes -= entry.buffer.length;
    fileCache.delete(key);
    return null;
  }
  // Refresh LRU order
  fileCache.delete(key);
  fileCache.set(key, entry);
  return entry;
}

function cacheSet(key, entry) {
  if (entry.buffer.length > MAX_CACHE_ENTRY_BYTES) return;
  const existing = fileCache.get(key);
  if (existing) {
    cacheBytes -= existing.buffer.length;
    fileCache.delete(key);
  }
  while (cacheBytes + entry.buffer.length > MAX_CACHE_BYTES && fileCache.size > 0) {
    const oldestKey = fileCache.keys().next().value;
    const oldest = fileCache.get(oldestKey);
    fileCache.delete(oldestKey);
    cacheBytes -= oldest.buffer.length;
  }
  fileCache.set(key, entry);
  cacheBytes += entry.buffer.length;
}

function safeJoin(root, decoded) {
  const joined = path.resolve(root, '.' + '/' + decoded.replace(/^\/+/, ''));
  return joined === path.resolve(root) || joined.startsWith(path.resolve(root) + path.sep) ? joined : null;
}

function cacheControlFor(reqPath, immutable) {
  if (reqPath === '/library/sw.js') return 'no-cache, no-store, must-revalidate';
  if (immutable || reqPath.startsWith('/assets/') || reqPath.startsWith('/shorts/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (LONG_ASSET_PREFIXES.some(prefix => reqPath.startsWith(prefix))) {
    return 'public, max-age=86400, stale-while-revalidate=604800';
  }
  return 'public, max-age=300, stale-while-revalidate=3600';
}

function pickEncoding(req, filePath, ext) {
  if (req.headers.range || !COMPRESSIBLE_EXT.has(ext)) return { encoding: '', diskFile: filePath };
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (accept.includes('br') && fs.existsSync(filePath + '.br')) {
    return { encoding: 'br', diskFile: filePath + '.br' };
  }
  if (accept.includes('gzip') && fs.existsSync(filePath + '.gz')) {
    return { encoding: 'gzip', diskFile: filePath + '.gz' };
  }
  return { encoding: '', diskFile: filePath };
}

function makeEtag(stat, encoding) {
  return `"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}${encoding ? '-' + encoding : ''}"`;
}

function sendFile(req, res, filePath, { immutable = false, reqPath = '' } = {}) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const compressible = COMPRESSIBLE_EXT.has(ext);
    const cacheControl = cacheControlFor(reqPath, immutable);

    if (req.headers.range && req.method === 'GET') {
      const total = stat.size;
      const headers = {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cacheControl,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
        'X-Content-Type-Options': 'nosniff',
      };
      if (compressible) headers['Vary'] = 'Accept-Encoding';
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2])) { res.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` }).end(); return; }
      let start = 0, end = total - 1;
      if (!match[1]) { start = Math.max(0, total - Number(match[2])); }
      else { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), total - 1); }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= total) {
        res.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` }).end(); return;
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
      headers['Content-Length'] = Math.max(0, end - start + 1);
      res.writeHead(206, headers);
      if (total === 0) { res.end(); return; }
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    const { encoding, diskFile } = pickEncoding(req, filePath, ext);
    const sendWithStat = (targetStat, targetPath, activeEncoding) => {
      const etag = makeEtag(targetStat, activeEncoding);
      const headers = {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cacheControl,
        'ETag': etag,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
        'X-Content-Type-Options': 'nosniff',
      };
      if (compressible) headers['Vary'] = 'Accept-Encoding';
      if (activeEncoding) headers['Content-Encoding'] = activeEncoding;
      if (reqPath === '/library/sw.js') headers['Service-Worker-Allowed'] = '/';

      const ifNoneMatch = req.headers['if-none-match'];
      if (ifNoneMatch && ifNoneMatch.split(',').map(v => v.trim()).includes(etag)) {
        res.writeHead(304, headers).end();
        return;
      }

      headers['Content-Length'] = targetStat.size;
      if (req.method === 'HEAD' || targetStat.size === 0) {
        res.writeHead(200, headers).end();
        return;
      }

      if (targetStat.size <= MAX_CACHE_ENTRY_BYTES) {
        const cacheKey = `${targetPath}:${activeEncoding}`;
        const cached = cacheGet(cacheKey, targetStat.mtimeMs);
        if (cached) {
          res.writeHead(200, headers).end(cached.buffer);
          return;
        }
        fs.readFile(targetPath, (readErr, buffer) => {
          if (readErr) {
            if (!res.headersSent) res.writeHead(500).end('Read error');
            else res.destroy();
            return;
          }
          cacheSet(cacheKey, { buffer, mtimeMs: targetStat.mtimeMs });
          res.writeHead(200, headers).end(buffer);
        });
        return;
      }

      res.writeHead(200, headers);
      const stream = fs.createReadStream(targetPath);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    };

    if (!encoding) {
      sendWithStat(stat, filePath, '');
    } else {
      fs.stat(diskFile, (encErr, encStat) => {
        if (encErr || !encStat.isFile()) sendWithStat(stat, filePath, '');
        else sendWithStat(encStat, diskFile, encoding);
      });
    }
  });
}

function sendLibraryManifest(req, res, hostname) {
  const manifestPath = path.join(DIST, 'library/manifest.webmanifest');
  fs.readFile(manifestPath, 'utf8', (err, raw) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    let body = raw;
    if (hostname === 'library.acuity.institute') {
      try {
        const parsed = JSON.parse(raw);
        parsed.id = '/';
        parsed.scope = '/';
        parsed.start_url = '/';
        body = JSON.stringify(parsed, null, 2) + '\n';
      } catch {
        // Fall back to raw manifest if parsing fails.
      }
    }
    const buffer = Buffer.from(body, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
      'Vary': 'Host, Accept-Encoding',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': buffer.length,
    });
    res.end(req.method === 'HEAD' ? undefined : buffer);
  });
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) throw new Error('Invalid path');
  } catch { res.writeHead(400).end('Bad request'); return; }
  // Staging and preview deployments must never be indexed.
  if (BLOG.noindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  // Acuity Updates (Ghost) owns /blog/*, including its admin, API, images and assets.
  if (isBlogPath(pathname) && BLOG.upstream) { proxyToGhost(req, res, BLOG); return; }
  if (pathname === '/api/blog/latest' && ['GET', 'HEAD'].includes(req.method)) { handleLatestPosts(req, res); return; }
  if (pathname === '/robots.txt' && BLOG.noindex && ['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' }).end(req.method === 'HEAD' ? undefined : NOINDEX_ROBOTS); return;
  }
  if (pathname === '/api/feedback') { void handleFeedback(req, res); return; }
  if (pathname === '/api/enquiry') { void handleEnquiry(req, res); return; }
  if (pathname === '/api/librarian/voice-token') { void handleVoiceToken(req, res); return; }
  if (pathname.startsWith('/api/librarian/chat/')) { void handleChatProxy(req, res, pathname); return; }
  if (pathname.startsWith('/api/librarian/')) {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    void handleLibrarianApi(req, res, pathname, parsedUrl);
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS', 'Access-Control-Allow-Headers': 'Range' }).end(); return;
  }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' }).end(); return; }
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end(req.method === 'HEAD' ? undefined : 'ok'); return; }
  // The dedicated hostname is an entry to the same Library and immutable assets.
  // Keep the existing Institute URL canonical; the browser retains the alias.
  const hostname = String(req.headers.host || '').split(':')[0].toLowerCase();
  if (!BLOG.noindex && hostname.endsWith('.up.railway.app')) {
    const target = 'https://acuity.institute' + (req.url || '/');
    res.writeHead(301, { Location: target, 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'public, max-age=3600' }).end();
    return;
  }
  if (pathname === '/' && hostname === 'library.acuity.institute') {
    sendFile(req, res, path.join(DIST, 'library/index.html'), { reqPath: '/library/' }); return;
  }
  if (pathname === '/library/manifest.webmanifest') {
    sendLibraryManifest(req, res, hostname); return;
  }
  if (pathname.endsWith('.br') || pathname.endsWith('.gz')) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(req.method === 'HEAD' ? undefined : 'Not found'); return;
  }
  if (libraryRedirects.has(pathname)) { res.writeHead(308, { Location: libraryRedirects.get(pathname) }).end(); return; }
  if (pathname.startsWith('/shorts/')) {
    const file = safeJoin(SHORTS_DIR, pathname.slice('/shorts/'.length));
    if (!file) { res.writeHead(400).end('Bad request'); return; }
    sendFile(req, res, file, { immutable: true, reqPath: pathname }); return;
  }
  const diskPath = safeJoin(DIST, pathname);
  if (!diskPath) { res.writeHead(400).end('Bad request'); return; }
  fs.stat(diskPath, (err, stat) => {
    if (!err && stat.isDirectory()) {
      if (!pathname.endsWith('/')) {
        const query = new URL(req.url || '/', 'http://localhost').search;
        res.writeHead(308, { Location: pathname + '/' + query }).end(); return;
      }
      sendFile(req, res, path.join(diskPath, 'index.html'), { reqPath: pathname + 'index.html' }); return;
    }
    if (!err && stat.isFile()) { sendFile(req, res, diskPath, { reqPath: pathname }); return; }
    // Never return the SPA's HTML with status 200 for missing books, metadata or unknown pages.
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(req.method === 'HEAD' ? undefined : '<!doctype html><title>Not found | Acuity Institute</title><h1>Page not found</h1><p><a href="/library/">Browse the Acuity Library</a></p>');
  });
});

// Exceed Railway's Envoy idle keep-alive window so proxied sockets do not hit 502s.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    const timer = setTimeout(() => process.exit(0), 10_000);
    timer.unref();
    server.close(() => process.exit(0));
  });
}

server.listen(PORT, '0.0.0.0', () => console.log(`acuity-landing listening on ${PORT}; shorts from ${SHORTS_DIR}; blog ${BLOG.upstream ? 'proxied to ' + BLOG.upstream.host : 'not configured'}`));
