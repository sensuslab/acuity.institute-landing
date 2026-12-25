import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isBlogPath, isBlogIndexPath, replaceBlogIndexSocialTags, toCard, createLatestHandler, blogConfig } from '../server-blog.mjs';

const seen = [];
let ghost; let ghostPort; let site; let bare;
const sitePort = 35000 + Math.floor(Math.random() * 5000);
const barePort = sitePort + 1;
const shorts = fs.mkdtempSync(path.join(os.tmpdir(), 'acuity-blog-'));

function start(port, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), SHORTS_DIR: shorts, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => reject(new Error('server did not start')), 5000);
    child.stdout.once('data', () => { clearTimeout(timer); resolve(child); });
    child.once('error', reject);
  });
}

before(async () => {
  ghost = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      if (req.url.startsWith('/blog/ghost/api/content/posts/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ posts: [{ title: 'First light', url: 'https://staging.example/blog/first-light/', excerpt: 'An  opening   note.', feature_image: 'https://staging.example/blog/content/images/2026/12/a.jpg', feature_image_alt: 'Arch', primary_tag: { name: 'Library' }, published_at: '2026-12-01T09:00:00.000Z', reading_time: 4 }] }));
        return;
      }
      if (req.headers.range) { res.writeHead(206, { 'Content-Range': 'bytes 0-1/10', 'Content-Type': 'image/jpeg' }); res.end('ab'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'ghost-admin-api-session=x; Path=/blog/ghost' });
      res.end('<h1>ghost ' + req.method + ' ' + req.url + '</h1>');
    });
  });
  await new Promise(resolve => ghost.listen(0, '127.0.0.1', resolve));
  ghostPort = ghost.address().port;
  site = await start(sitePort, { GHOST_INTERNAL_URL: 'http://127.0.0.1:' + ghostPort, GHOST_CONTENT_API_KEY: 'test-key', SITE_NOINDEX: 'true' });
  bare = await start(barePort, { GHOST_INTERNAL_URL: '', GHOST_CONTENT_API_KEY: '', SITE_NOINDEX: '' });
});
after(() => { site?.kill(); bare?.kill(); ghost?.close(); fs.rmSync(shorts, { recursive: true, force: true }); });

test('Only /blog and its descendants belong to Ghost', () => {
  assert.equal(isBlogPath('/blog'), true);
  assert.equal(isBlogPath('/blog/'), true);
  assert.equal(isBlogPath('/blog/ghost/api/admin/session'), true);
  assert.equal(isBlogPath('/blogroll'), false);
  assert.equal(isBlogPath('/blog-old/'), false);
  assert.equal(isBlogPath('/library/blog/'), false);
});

test('Blog pages, admin writes and ranged images are streamed to Ghost with the public host', async () => {
  const page = await fetch(`http://127.0.0.1:${sitePort}/blog/first-light/?ref=home`, { headers: { 'x-forwarded-proto': 'https', host: 'acuity-staging.example' } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /ghost GET \/blog\/first-light\/\?ref=home/);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(page.headers.get('set-cookie'), /Path=\/blog\/ghost/);
  const forwarded = seen.find(entry => entry.url === '/blog/first-light/?ref=home');
  assert.equal(forwarded.headers['x-forwarded-proto'], 'https');
  assert.ok(forwarded.headers['x-forwarded-for']);

  const login = await fetch(`http://127.0.0.1:${sitePort}/blog/ghost/api/admin/session/`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://acuity-staging.example' }, body: JSON.stringify({ username: 'a', password: 'b' }) });
  assert.equal(login.status, 200);
  const post = seen.find(entry => entry.method === 'POST');
  assert.equal(post.url, '/blog/ghost/api/admin/session/');
  assert.equal(post.body, JSON.stringify({ username: 'a', password: 'b' }));
  assert.equal(post.headers.origin, 'https://acuity-staging.example');

  const image = await fetch(`http://127.0.0.1:${sitePort}/blog/content/images/a.jpg`, { headers: { range: 'bytes=0-1' } });
  assert.equal(image.status, 206);
  assert.equal(image.headers.get('content-range'), 'bytes 0-1/10');

  const notBlog = await fetch(`http://127.0.0.1:${sitePort}/blogroll`);
  assert.equal(notBlog.status, 404, 'Neighbouring paths stay with the static site');
});

test('Latest posts are mapped to relative URLs and cached; the key never reaches the browser', async () => {
  const before = seen.filter(entry => entry.url.startsWith('/blog/ghost/api/content/')).length;
  const first = await fetch(`http://127.0.0.1:${sitePort}/api/blog/latest`);
  const body = await first.json();
  assert.equal(first.status, 200);
  assert.deepEqual(body.posts[0], { title: 'First light', url: '/blog/first-light/', excerpt: 'An opening note.', image: '/blog/content/images/2026/12/a.jpg', imageAlt: 'Arch', tag: 'Library', publishedAt: '2026-12-01T09:00:00.000Z', readingTime: 4 });
  assert.ok(!JSON.stringify(body).includes('test-key'));
  await fetch(`http://127.0.0.1:${sitePort}/api/blog/latest`);
  const calls = seen.filter(entry => entry.url.startsWith('/blog/ghost/api/content/'));
  assert.equal(calls.length - before, 1, 'Second request is served from cache');
  assert.match(calls.at(-1).url, /key=test-key/);
  assert.match(calls.at(-1).url, /limit=3/);
});

test('Staging robots.txt disallows everything', async () => {
  const robots = await fetch(`http://127.0.0.1:${sitePort}/robots.txt`);
  assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
});

test('Without Ghost configured, /blog stays a 404 and the homepage feed reports unconfigured', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${barePort}/blog/`)).status, 404);
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${barePort}/api/blog/latest`)).json(), { posts: [], status: 'unconfigured' });
  assert.equal((await fetch(`http://127.0.0.1:${barePort}/`)).headers.get('x-robots-tag'), null);
});

test('Blog index replaces Ghost default social tags without affecting article pages', () => {
  assert.equal(isBlogIndexPath('/blog'), true);
  assert.equal(isBlogIndexPath('/blog/'), true);
  assert.equal(isBlogIndexPath('/blog/first-light/'), false);
  const sample = `<!doctype html><html><head><title>Updates | Acuity Institute</title>
<meta property="og:site_name" content="Ghost Default" />
<meta property="og:image" content="https://acuity.institute/blog/content/images/default-cover.jpg" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="https://acuity.institute/blog/content/images/default-cover.jpg" />
<meta name="description" content="News, notes and new work from the Acuity Institute." />
</head><body><h1>Updates</h1></body></html>`;
  const updated = replaceBlogIndexSocialTags(sample);
  assert.equal((updated.match(/property="og:image"/g) || []).length, 1);
  assert.equal((updated.match(/name="twitter:image"/g) || []).length, 1);
  assert.equal((updated.match(/property="og:site_name"/g) || []).length, 1);
  assert.ok(updated.includes('content="https://acuity.institute/social/acuity-blog-og-1200x630.png"'));
  assert.ok(updated.includes('content="https://acuity.institute/social/acuity-blog-x-1200x600.png"'));
  assert.ok(updated.includes('content="Acuity.Institute Updates"'));
  assert.ok(updated.includes('content="@acuitywisdom"'));
  assert.ok(!updated.includes('default-cover.jpg'));
  assert.ok(updated.includes('<meta name="description" content="News, notes and new work from the Acuity Institute." />'));
});

test('An unreachable Ghost degrades to an empty feed rather than an error', async () => {
  const config = blogConfig({ GHOST_INTERNAL_URL: 'http://127.0.0.1:1', GHOST_CONTENT_API_KEY: 'k' });
  const handler = createLatestHandler(config, async () => { throw new Error('down'); });
  const result = await new Promise(resolve => {
    const res = { writeHead(status, headers) { this.status = status; this.headers = headers; return this; }, end(body) { resolve({ status: this.status, body: JSON.parse(body) }); } };
    handler({ method: 'GET', headers: { host: 'x' } }, res);
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { posts: [], status: 'unavailable' });
  assert.equal(toCard({ title: 'T', url: null }).url, '/blog/');
});
