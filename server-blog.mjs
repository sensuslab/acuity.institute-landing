// Acuity Updates: /blog/* is served by a separate Ghost service over Railway's
// private network. This module keeps that wiring out of the static server.
import http from 'node:http';
import https from 'node:https';

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host']);

/** True for /blog and anything beneath it (never /blogroll or /blog-old). */
export function isBlogPath(pathname) {
  return pathname === '/blog' || pathname.startsWith('/blog/');
}

export function blogConfig(env = process.env) {
  const upstream = (env.GHOST_INTERNAL_URL || '').trim().replace(/\/+$/, '');
  return {
    upstream: upstream ? new URL(upstream) : null,
    contentKey: (env.GHOST_CONTENT_API_KEY || '').trim(),
    noindex: /^(1|true|yes)$/i.test(env.SITE_NOINDEX || ''),
    cacheMs: Math.max(5_000, Number(env.BLOG_LATEST_CACHE_MS) || 60_000),
  };
}

function forwardedHeaders(req, upstream) {
  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) if (!HOP_BY_HOP.has(key)) headers[key] = value;
  const publicHost = String(req.headers['x-forwarded-host'] || req.headers.host || upstream.host);
  headers.host = publicHost;
  headers['x-forwarded-host'] = publicHost;
  headers['x-forwarded-proto'] = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const prior = req.headers['x-forwarded-for'];
  const client = req.socket?.remoteAddress || '';
  headers['x-forwarded-for'] = prior ? `${prior}, ${client}` : client;
  return headers;
}

const BLOG_INDEX_SOCIAL_HEAD = [
  '<meta property="og:site_name" content="Acuity.Institute Updates" />',
  '<meta property="og:type" content="website" />',
  '<meta property="og:locale" content="en_GB" />',
  '<meta property="og:url" content="https://acuity.institute/blog/" />',
  '<meta property="og:title" content="Updates | Acuity Institute" />',
  '<meta property="og:description" content="News, notes and new work from the Acuity Institute." />',
  '<meta property="og:image" content="https://acuity.institute/social/acuity-blog-og-1200x630.png" />',
  '<meta property="og:image:secure_url" content="https://acuity.institute/social/acuity-blog-og-1200x630.png" />',
  '<meta property="og:image:type" content="image/png" />',
  '<meta property="og:image:width" content="1200" />',
  '<meta property="og:image:height" content="630" />',
  '<meta property="og:image:alt" content="News from the Institute. Notes on the Acuity Library, Instruments of Clarity and work in progress, illustrated with gold editorial folios." />',
  '<meta name="twitter:card" content="summary_large_image" />',
  '<meta name="twitter:title" content="Updates | Acuity Institute" />',
  '<meta name="twitter:description" content="News, notes and new work from the Acuity Institute." />',
  '<meta name="twitter:image" content="https://acuity.institute/social/acuity-blog-x-1200x600.png" />',
  '<meta name="twitter:image:alt" content="News from the Institute. Notes on the Acuity Library, Instruments of Clarity and work in progress, illustrated with gold editorial folios." />',
  '<meta name="twitter:site" content="@acuitywisdom" />',
  '<meta name="twitter:url" content="https://acuity.institute/blog/" />',
].join('\n');

export function isBlogIndexPath(pathname) {
  return pathname === '/blog' || pathname === '/blog/';
}

export function replaceBlogIndexSocialTags(html) {
  const headEnd = html.search(/<\/head>/i);
  if (headEnd === -1) return html;
  let head = html.slice(0, headEnd);
  head = head.replace(/<meta\b[^>]*\b(?:property|name)\s*=\s*["'](?:og:(?:site_name|type|locale|url|title|description|image(?::[a-z_]+)?)|twitter:[a-z_:]+)["'][^>]*>\s*/gi, '');
  return head + BLOG_INDEX_SOCIAL_HEAD + '\n' + html.slice(headEnd);
}

/** Stream one request to Ghost and its response back, unchanged apart from hop-by-hop headers.
 * For the /blog/ index HTML response, replace Ghost's default publication-cover OG/X tags. */
export function proxyToGhost(req, res, config) {
  const { upstream } = config;
  const client = upstream.protocol === 'https:' ? https : http;
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  const rewriteIndex = req.method === 'GET' && isBlogIndexPath(pathname);
  const headersToSend = forwardedHeaders(req, upstream);
  if (rewriteIndex) delete headersToSend['accept-encoding'];
  const upstreamReq = client.request({
    protocol: upstream.protocol, hostname: upstream.hostname.replace(/^\[|\]$/g, ''), port: upstream.port || (upstream.protocol === 'https:' ? 443 : 80),
    method: req.method, path: req.url, headers: headersToSend, timeout: 60_000,
  }, upstreamRes => {
    const headers = {};
    for (const [key, value] of Object.entries(upstreamRes.headers)) if (!HOP_BY_HOP.has(key) || key === 'transfer-encoding') headers[key] = value;
    delete headers['transfer-encoding'];
    if (config.noindex) headers['x-robots-tag'] = 'noindex, nofollow';
    const contentType = String(upstreamRes.headers['content-type'] || '').toLowerCase();
    const contentEncoding = String(upstreamRes.headers['content-encoding'] || '').toLowerCase();
    if (rewriteIndex && upstreamRes.statusCode === 200 && contentType.includes('text/html') && !contentEncoding) {
      const chunks = [];
      let bytes = 0;
      upstreamRes.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 5_000_000) { upstreamReq.destroy(new Error('Blog index response too large')); return; }
        chunks.push(chunk);
      });
      upstreamRes.on('end', () => {
        if (res.writableEnded) return;
        const body = Buffer.from(replaceBlogIndexSocialTags(Buffer.concat(chunks).toString('utf8')), 'utf8');
        headers['content-length'] = String(body.length);
        res.writeHead(200, headers);
        res.end(body);
      });
      upstreamRes.on('error', () => res.destroy());
      return;
    }
    res.writeHead(upstreamRes.statusCode || 502, headers);
    upstreamRes.pipe(res);
    upstreamRes.on('error', () => res.destroy());
  });
  upstreamReq.on('timeout', () => upstreamReq.destroy(new Error('Ghost timed out')));
  upstreamReq.on('error', () => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '30', ...(config.noindex ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}) })
      .end(req.method === 'HEAD' ? undefined : '<!doctype html><title>Updates are resting | Acuity Institute</title><h1>Updates are briefly unavailable</h1><p><a href="/">Return to Acuity Institute</a> · <a href="/library/">Browse the Library</a></p>');
  });
  res.on('close', () => { if (!upstreamReq.writableEnded || !res.writableFinished) upstreamReq.destroy(); });
  req.pipe(upstreamReq);
}

/** Reduce a Ghost Content API post to what the homepage needs, with site-relative URLs. */
export function toCard(post) {
  const relative = value => {
    if (!value) return null;
    try { const url = new URL(value); return url.pathname + url.search; } catch { return value.startsWith('/') ? value : null; }
  };
  return {
    title: String(post.title || ''),
    url: relative(post.url) || '/blog/',
    excerpt: String(post.custom_excerpt || post.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 220),
    image: relative(post.feature_image),
    imageAlt: post.feature_image_alt || '',
    tag: post.primary_tag?.name || null,
    publishedAt: post.published_at || null,
    readingTime: post.reading_time == null || Number.isNaN(Number(post.reading_time)) ? null : Math.max(1, Math.round(Number(post.reading_time))),
  };
}

/** GET /api/blog/latest: the three newest posts, cached so the Content API key never reaches the browser. */
/** Minimal JSON GET over http(s) that, unlike fetch(), can present the public Host to Ghost. */
export function requestJson(url, headers, timeoutMs = 8_000) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(url, { method: 'GET', headers, timeout: timeoutMs }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; if (body.length > 2_000_000) req.destroy(new Error('Response too large')); });
      res.on('end', () => {
        if ((res.statusCode || 500) >= 300) { reject(new Error('Ghost responded ' + res.statusCode)); return; }
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Ghost timed out')));
    req.on('error', reject);
    req.end();
  });
}

export function createLatestHandler(config, getJson = requestJson) {
  let cache = null; let pending = null;
  async function load(host) {
    const url = new URL(config.upstream.href.replace(/\/$/, '') + '/blog/ghost/api/content/posts/');
    url.searchParams.set('key', config.contentKey);
    url.searchParams.set('limit', '3');
    url.searchParams.set('include', 'tags');
    url.searchParams.set('formats', 'plaintext'); // smallest body format; reading_time and primary_tag need full post objects
    const publicHost = host || config.upstream.host;
    const body = await getJson(url, { 'Accept-Version': 'v6.0', Accept: 'application/json', Host: publicHost, 'X-Forwarded-Host': publicHost, 'X-Forwarded-Proto': 'https' });
    return { posts: (body.posts || []).map(toCard) };
  }
  return async function handleLatest(req, res) {
    const send = (status, payload, maxAge) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}`, 'X-Content-Type-Options': 'nosniff', ...(config.noindex ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}) });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(payload));
    };
    if (!config.upstream || !config.contentKey) { send(200, { posts: [], status: 'unconfigured' }, 60); return; }
    const now = Date.now();
    if (cache && now - cache.at < config.cacheMs) { send(200, cache.data, 60); return; }
    try {
      pending ||= load(String(req.headers.host || '')).finally(() => { pending = null; });
      const data = await pending;
      cache = { at: Date.now(), data };
      send(200, data, 60);
    } catch {
      if (cache) send(200, { ...cache.data, stale: true }, 30);
      else send(200, { posts: [], status: 'unavailable' }, 15);
    }
  };
}

export const NOINDEX_ROBOTS = 'User-agent: *\nDisallow: /\n';
