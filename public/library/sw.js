const SHELL_CACHE = 'acuity-library-shell-v1';
const ASSETS_CACHE = 'acuity-library-assets-v1';
const BOOKS_CACHE = 'acuity-library-books-v1';
const MAX_CACHED_BOOKS = 25;
const R2_ORIGIN = 'https://assets.acuity.institute';

const PRECACHE_URLS = [
  '/library/',
  '/library/manifest.webmanifest',
  '/library/pwa/icon-192.png',
  '/library/pwa/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, ASSETS_CACHE, BOOKS_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('acuity-library-') && !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function putBounded(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  while (keys.length > MAX_CACHED_BOOKS) {
    const oldest = keys.shift();
    if (oldest) await cache.delete(oldest);
  }
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/library/pwa/') ||
    pathname.startsWith('/tools/icons/library/') ||
    pathname.startsWith('/pdfjs/')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  const url = new URL(request.url);

  // Never intercept API, blog proxy, or video endpoints.
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/') || url.pathname.startsWith('/blog/') || url.pathname.startsWith('/shorts/'))
  ) {
    return;
  }

  // R2 public catalogues: stale-while-revalidate.
  if (url.origin === R2_ORIGIN && url.pathname.startsWith('/library/catalogues/')) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS_CACHE);
      const cached = await cache.match(request);
      const network = fetch(request).then((res) => {
        if (res.ok) void cache.put(request, res.clone());
        return res;
      }).catch(() => null);
      if (cached) {
        void network;
        return cached;
      }
      const res = await network;
      return res || new Response('', { status: 503, statusText: 'Offline' });
    })());
    return;
  }

  // R2 non-range book/overview assets (EPUBs, Markdown, full PDF downloads): cache-first, bounded.
  if (url.origin === R2_ORIGIN && url.pathname.startsWith('/library/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(BOOKS_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const res = await fetch(request);
      if (res.ok) {
        event.waitUntil(putBounded(BOOKS_CACHE, request, res.clone()));
      }
      return res;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Same-origin Library navigation: network-first, falling back to cached page or Library shell offline.
  if (request.mode === 'navigate') {
    const scopePath = new URL(self.registration.scope).pathname;
    if (!url.pathname.startsWith(scopePath)) return;
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(request);
        if (res.ok) void cache.put(request, res.clone());
        return res;
      } catch {
        return (await cache.match(request)) || (await cache.match('/library/')) || new Response('Offline', { status: 503 });
      }
    })());
    return;
  }

  // Immutable bundles, icons, PWA images, and PDF.js decoders: cache-first with background refresh.
  if (isStaticAsset(url.pathname) || url.pathname === '/library/manifest.webmanifest') {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS_CACHE);
      const cached = await cache.match(request);
      const refresh = fetch(request).then((res) => {
        if (res.ok) void cache.put(request, res.clone());
        return res;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(refresh);
        return cached;
      }
      return (await refresh) || new Response('', { status: 503 });
    })());
  }
});
