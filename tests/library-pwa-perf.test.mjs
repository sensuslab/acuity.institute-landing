import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const port = 33000 + Math.floor(Math.random() * 5000);
const origin = `http://127.0.0.1:${port}`;
const shorts = fs.mkdtempSync(path.join(os.tmpdir(), 'acuity-pwa-perf-'));
let server;

before(async () => {
  fs.writeFileSync(path.join(shorts, 'clip.mp4'), '0123456789abcdef');
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: String(port), SHORTS_DIR: shorts },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start')), 5000);
    server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    server.once('error', reject);
  });
});

after(() => {
  server?.kill();
  fs.rmSync(shorts, { recursive: true, force: true });
});

function rawRequest(pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(origin + pathname, { headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('Static server serves Brotli/Gzip precompressed assets, ETag 304, immutable assets, and uncompressed 206 ranges', async () => {
  const rawHtml = fs.readFileSync('dist/library/index.html');

  const brRes = await rawRequest('/library/', { 'Accept-Encoding': 'br, gzip' });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.headers['content-encoding'], 'br');
  assert.match(String(brRes.headers.vary), /Accept-Encoding/i);
  assert.ok(brRes.body.length < rawHtml.length);
  assert.deepEqual(zlib.brotliDecompressSync(brRes.body), rawHtml);

  const gzRes = await rawRequest('/library/', { 'Accept-Encoding': 'gzip' });
  assert.equal(gzRes.status, 200);
  assert.equal(gzRes.headers['content-encoding'], 'gzip');
  assert.ok(gzRes.body.length < rawHtml.length);
  assert.deepEqual(zlib.gunzipSync(gzRes.body), rawHtml);

  // Conditional ETag 304
  assert.ok(brRes.headers.etag);
  const notMod = await rawRequest('/library/', {
    'Accept-Encoding': 'br, gzip',
    'If-None-Match': brRes.headers.etag,
  });
  assert.equal(notMod.status, 304);
  assert.equal(notMod.body.length, 0);

  // Sidecar .br/.gz files are never directly exposed
  assert.equal((await rawRequest('/library/index.html.br')).status, 404);
  assert.equal((await rawRequest('/library/index.html.gz')).status, 404);

  // Hashed Vite assets get immutable Cache-Control
  const jsAsset = fs.readdirSync('dist/assets').find((name) => name.endsWith('.js'));
  assert.ok(jsAsset);
  const assetRes = await rawRequest(`/assets/${jsAsset}`, { 'Accept-Encoding': 'br' });
  assert.equal(assetRes.status, 200);
  assert.equal(assetRes.headers['cache-control'], 'public, max-age=31536000, immutable');

  // Range 206 stays uncompressed
  const rangeRes = await rawRequest('/shorts/clip.mp4', {
    'Accept-Encoding': 'br, gzip',
    Range: 'bytes=0-3',
  });
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers['content-encoding'], undefined);
  assert.equal(rangeRes.body.toString(), '0123');
});

test('PWA manifest, service worker, and Apple meta tags are scoped to the Library only', async () => {
  const homeRes = await rawRequest('/');
  assert.equal(homeRes.status, 200);
  const homeHtml = homeRes.body.toString('utf8');
  assert.doesNotMatch(homeHtml, /rel="manifest"/);
  assert.doesNotMatch(homeHtml, /apple-mobile-web-app-capable/);

  for (const route of ['/library/', '/library/timeline/']) {
    const html = (await rawRequest(route)).body.toString('utf8');
    assert.match(html, /<link rel="manifest" href="\/library\/manifest\.webmanifest"/, route);
    assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\/library\/pwa\/apple-touch-icon\.png"/, route);
    assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes"/, route);
    assert.match(html, /<meta name="apple-mobile-web-app-title" content="Acuity\.Library"/, route);
  }

  const manifestRes = await rawRequest('/library/manifest.webmanifest');
  assert.equal(manifestRes.status, 200);
  assert.match(String(manifestRes.headers['content-type']), /application\/manifest\+json/);
  const manifest = JSON.parse(manifestRes.body.toString('utf8'));
  assert.equal(manifest.name, 'Acuity.Library');
  assert.equal(manifest.start_url, '/library/');
  assert.equal(manifest.scope, '/library/');
  for (const icon of manifest.icons) {
    assert.equal((await rawRequest(icon.src)).status, 200, icon.src);
  }

  const hostManifestRes = await rawRequest('/library/manifest.webmanifest', { Host: 'library.acuity.institute' });
  assert.equal(hostManifestRes.status, 200);
  const hostManifest = JSON.parse(hostManifestRes.body.toString('utf8'));
  assert.equal(hostManifest.start_url, '/');
  assert.equal(hostManifest.scope, '/');
  assert.equal(hostManifest.id, '/');

  const swRes = await rawRequest('/library/sw.js');
  assert.equal(swRes.status, 200);
  assert.match(String(swRes.headers['content-type']), /text\/javascript/);
  assert.equal(swRes.headers['cache-control'], 'no-cache, no-store, must-revalidate');
  assert.equal(swRes.headers['service-worker-allowed'], '/');

  for (const img of ['/library/pwa/library-icon-spotlight.jpg', '/library/pwa/library-icon-spotlight.webp']) {
    assert.equal((await rawRequest(img)).status, 200, img);
  }
});

test('Slim client catalogue preserves record count and omits build-only metadata', () => {
  const full = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
  const slim = JSON.parse(fs.readFileSync('src/data/libraryCatalogueClient.json', 'utf8'));
  assert.equal(slim.length, full.length);
  const fullBytes = fs.statSync('src/data/libraryCatalogue.json').size;
  const slimBytes = fs.statSync('src/data/libraryCatalogueClient.json').size;
  assert.ok(slimBytes < fullBytes * 0.65, `Expected slim catalogue (${slimBytes}) to be <65% of full (${fullBytes})`);
  for (const book of slim) {
    assert.equal(book.sourceMetadata, undefined);
    assert.equal(book.rightsMetadata, undefined);
    assert.equal(book.sourceBodySha256, undefined);
  }
});

test('LibraryInstallPrompt renders branded copy, Share SVG icon, and spotlight image', async () => {
  const outfile = path.resolve('node_modules/.cache/library-install-prompt-test.cjs');
  await build({
    entryPoints: ['src/components/LibraryInstallPrompt.tsx'],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    packages: 'external',
    loader: { '.css': 'empty' },
  });
  const { default: LibraryInstallPrompt } = createRequire(import.meta.url)(outfile);
  const html = renderToStaticMarkup(createElement(LibraryInstallPrompt, { open: true, onDismiss: () => {} }));
  assert.ok(html.includes('Install Acuity.Library'));
  assert.ok(html.includes('Add to Home for Best Experience'));
  assert.ok(html.includes('Tap the Share icon'));
  assert.ok(html.includes('Add to Home Screen'));
  assert.ok(html.includes('Got it'));
  assert.ok(html.includes('/library/pwa/library-icon-spotlight.jpg'));
  assert.ok(html.includes('<svg'));
});
