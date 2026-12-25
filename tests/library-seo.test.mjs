import { parseCsv } from '../scripts/library-audio.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import JSZip from 'jszip';
import { attribution, categoryHubs, isPublicSourceUrl, pageTexts, validateSlugs } from '../scripts/library-seo.mjs';

const books = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
const categories = JSON.parse(fs.readFileSync('src/data/libraryCategories.json', 'utf8'));
const port = 31000 + Math.floor(Math.random() * 6000);
const origin = `http://127.0.0.1:${port}`;
const shorts = fs.mkdtempSync(path.join(os.tmpdir(), 'acuity-seo-'));
let server;
before(async () => {
  server = spawn(process.execPath, ['server.mjs'], {env: {...process.env, PORT: String(port), SHORTS_DIR: shorts}, stdio: ['ignore', 'pipe', 'pipe']});
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start')), 5000);
    server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    server.once('error', reject);
  });
});
after(() => { server?.kill(); fs.rmSync(shorts, {recursive: true, force: true}); });
const graphOf = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const d = JSON.parse(m[1]); return d['@graph'] || [d]; });

test('Slugs are stable record ids, unique and clear of reserved Library paths', () => {
  validateSlugs(books);
  assert.throws(() => validateSlugs([{id: 'books'}]), /reserved/);
  assert.throws(() => validateSlugs([{id: 'timeline'}]), /reserved/);
  assert.throws(() => validateSlugs([{id: 'mcp'}]), /reserved/);
  assert.throws(() => validateSlugs([{id: 'a'}, {id: 'a'}]), /Duplicate/);
});

test('Library MCP guide links a public, self-contained ChatGPT download', async () => {
  const route = '/library/mcp/';
  const canonical = 'https://acuity.institute' + route;
  const page = await fetch(origin + route);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`));
  assert.ok(graphOf(html).some(node => node['@type'] === 'WebPage' && node.url === canonical));
  assert.ok(html.includes('/tools/icons/library/favicon.ico'));
  assert.match(html, /Free, always/);
  assert.match(html, /Copy prompt/);
  assert.match(html, /Streamable HTTP/);
  assert.ok((await (await fetch(origin + '/library/')).text()).includes(`href="${route}"`));
  assert.ok((await (await fetch(origin + '/sitemap.xml')).text()).includes(`<loc>${canonical}</loc>`));
  const [,file] = html.match(/href="(\/library\/mcp\/[^"]+\.zip)"/);
  const [,prompt] = html.match(/<details class="mcp-preview">.*?<p>([\s\S]*?)<\/p>/);
  assert.match(prompt, /Install only Library Librarian \(library-librarian\)/);
  assert.ok(prompt.includes('https://github.com/ethanjamesfarrell/acuity-skills'));
  assert.ok(prompt.includes('https://raw.githubusercontent.com/ethanjamesfarrell/acuity-skills/main/dist/library-librarian.zip'));
  assert.match(prompt, /Streamable HTTP/);
  assert.match(prompt, /get_library_stats/);
  assert.ok(html.replace(/<!--.*?-->/g, '').includes(`${books.length.toLocaleString()} records`));
  assert.match(html, /What you can do/);
  const response = await fetch(origin + file);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  const zip = await JSZip.loadAsync(await response.arrayBuffer(), {checkCRC32: true});
  const read = name => zip.file(name).async('string');
  const manifest = JSON.parse(await read('plugin.json'));
  assert.equal(manifest.name, 'acuity-library-librarian');
  assert.equal(manifest.author.email, undefined);
  assert.ok(file.endsWith(`-${manifest.version}.zip`));
  const config = JSON.parse(await read('mcp.json')).mcpServers['acuity-library'];
  assert.equal(config.url, 'https://library-mcp.acuity.institute/mcp');
  assert.ok(prompt.includes(config.url));
  assert.equal(config.type, 'streamable-http');
  assert.equal(config.extensions['com.openai'].auth.type, 'none');
  const skill = 'skills/library-librarian/';
  assert.match(await read(skill + 'SKILL.md'), /name: library-librarian/);
  assert.match(await read(skill + 'SKILL.md'), /library_card_url/);
  for (const ref of ['catalogue', 'institute']) {
    assert.ok(zip.file(skill + 'references/' + ref + '.md'));
  }
});

test('Timeline is discoverable and its direct URL retains view filters', async () => {
  const query = '?view=content&collection=Philosophy';
  const redirect = await fetch(`${origin}/library/timeline${query}`, {redirect: 'manual'});
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), `/library/timeline/${query}`);
  const response = await fetch(`${origin}/library/timeline/${query}`);
  assert.equal(response.status, 200);
  const html = await response.text();
  const canonical = 'https://acuity.institute/library/timeline/';
  assert.match(html, /<h1>Library Timeline<\/h1>/);
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}" />`));
  assert.ok(html.includes(`<meta property="og:url" content="${canonical}" />`));
  assert.ok(html.includes('/tools/icons/library/favicon.ico'));
  assert.ok(graphOf(html).some(node => node['@type'] === 'WebPage' && node.url === canonical));
  const catalogue = await (await fetch(`${origin}/library/`)).text();
  assert.ok(catalogue.includes('href="/library/timeline/"'));
  const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
  assert.ok(sitemap.includes(`<loc>${canonical}</loc>`));
});

test('Every edition card and CSV row carry the compiled MCP policy', () => {
  const [columns, ...rows] = parseCsv(fs.readFileSync('content/library-manifest.csv', 'utf8'));
  const byId = new Map(rows.map(row => [row[columns.indexOf('id')], row]));
  assert.equal(byId.size, books.length);
  for (const book of books) {
    const row = byId.get(book.id);
    const policy = book.rightsMetadata?.mcp_use || '';
    assert.equal(row[columns.indexOf('mcp_use')], policy, book.id);
    assert.equal(row[columns.indexOf('author')], book.author || '', book.id);
    if (policy === 'personal_use') {
      const html = fs.readFileSync(`dist/library/${book.id}/index.html`, 'utf8');
      assert.ok(html.includes('id="rights"') && html.includes('href="/library/mcp/"'), book.id);
    }
  }
});

test('Every record has a unique title and meta description', () => {
  const {titles, descriptions} = pageTexts(books);
  assert.equal(new Set(titles.values()).size, books.length);
  assert.equal(new Set(descriptions.values()).size, books.length);
  for (const d of descriptions.values()) assert.ok(d.length >= 50 && d.length <= 160, d);
});

test('Attribution never presents a tradition or "Unknown" as an author', () => {
  assert.deepEqual(attribution({author: 'Traditional · Hindu', translator: 'Swami Paramananda'}), {author: '', translator: 'Swami Paramananda', tradition: 'Hindu', display: 'Traditional · Hindu'});
  assert.equal(attribution({author: 'Unknown'}).author, '');
  assert.deepEqual(attribution({author: 'Proclus (Taylor trans)'}).translator, 'Taylor');
  assert.equal(attribution({author: 'R. H. Charles (trans)'}).author, '');
});

test('Access-bearing intake URLs are never treated as public sources', () => {
  assert.equal(isPublicSourceUrl('https://www.dropbox.com/scl/fo/x?rlkey=abc'), false);
  assert.equal(isPublicSourceUrl('https://example.org/file?token=abc'), false);
  assert.equal(isPublicSourceUrl('https://www.gutenberg.org/ebooks/216'), true);
});

test('Each record page is server-rendered with canonical, OG image, Book JSON-LD and breadcrumbs', async () => {
  const sample = [books[0], books.find(b => b.kind === 'presentation'), books.find(b => b.author.startsWith('Traditional')), books.at(-1)];
  for (const book of sample) {
    const res = await fetch(`${origin}/library/${book.id}/`);
    assert.equal(res.status, 200, book.id);
    const html = await res.text();
    const canonical = `https://acuity.institute/library/${book.id}/`;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}" />`));
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}" />`));
    assert.match(html, /<meta property="og:image" content="https:\/\/acuity\.institute\/og\.png" \/>/);
    assert.ok(html.includes('<h1>'));
    assert.match(html, /data-article-share aria-haspopup="dialog" hidden>Share/);
    assert.match(html, /src="\/library\/share\.js"/);
    assert.ok(html.includes('href="/library/"'));
    const graph = graphOf(html);
    const work = graph.find(n => n['@id'] === canonical + '#work');
    assert.equal(work['@type'], book.kind === 'presentation' ? 'PresentationDigitalDocument' : 'Book');
    assert.equal(work.name, book.title);
    assert.equal(work.isPartOf['@id'], 'https://acuity.institute/library/#collection');
    assert.ok(work.inLanguage);
    assert.ok(graph.some(n => n['@type'] === 'BreadcrumbList' && n.itemListElement.at(-1).item === canonical));
    assert.ok(graph.some(n => n['@id'] === 'https://acuity.institute/#organization'));
    assert.doesNotMatch(html, /dropbox|rlkey/i);
  }
  assert.equal((await fetch(`${origin}/library/not-a-real-book/`)).status, 404);
  const redirect = await fetch(`${origin}/library/${books[0].id}`, {redirect: 'manual'});
  assert.equal(redirect.status, 308);
});

test('Collection hubs and the sitemap list every record page', async () => {
  const {hubs} = categoryHubs(books, categories);
  const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
  for (const book of books) assert.ok(sitemap.includes(`<loc>https://acuity.institute/library/${book.id}/</loc><lastmod>`), book.id);
  for (const hub of hubs) {
    assert.ok(sitemap.includes(`<loc>https://acuity.institute${hub.path}</loc>`));
    assert.ok(fs.existsSync(`dist${hub.path}index.html`));
  }
  const top = hubs.find(h => h.depth === 0);
  const html = await (await fetch(origin + top.path)).text();
  for (const book of top.books) assert.ok(html.includes(`href="/library/${book.id}/"`));
  assert.ok(graphOf(html).some(n => n['@type'] === 'CollectionPage' && n.mainEntity?.numberOfItems === top.books.length));
  assert.equal(new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])).size, [...sitemap.matchAll(/<loc>/g)].length);
});

test('The practice edition remains available without featuring in the catalogue index', async () => {
  const guide = JSON.parse(fs.readFileSync('src/data/readerGuide.json', 'utf8'));
  const index = await (await fetch(origin + '/library/')).text();
  assert.ok(!index.includes(guide.id));
  const response = await fetch(`${origin}/library/${guide.id}.epub`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/epub+zip');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.readUInt16LE(8), 0); // The EPUB mimetype entry is stored first and uncompressed.
  assert.equal(bytes.subarray(30, 38).toString(), 'mimetype');
  const epub = await JSZip.loadAsync(bytes);
  const toc = await epub.file('EPUB/nav.xhtml').async('string');
  const manifest = await epub.file('EPUB/book.opf').async('string');
  for (const [index, chapter] of guide.chapters.entries()) {
    const filename = `chapter-${index + 1}.xhtml`;
    assert.ok(toc.includes(`href="${filename}">${chapter.title}</a>`));
    const content = await epub.file(`EPUB/${filename}`).async('string');
    const figure = `controls-${chapter.cue}.svg`;
    assert.ok(content.includes('ACUITY INSTITUTE'));
    assert.ok(content.includes(`src="${figure}" alt="${chapter.diagramAlt}"`));
    assert.ok(manifest.includes(`href="${figure}" media-type="image/svg+xml"`));
    assert.match(await epub.file(`EPUB/${figure}`).async('string'), /marker-end="url\(#tip\)"/);
  }
  const sitemap = await (await fetch(origin + '/sitemap.xml')).text();
  assert.ok(!sitemap.includes(guide.id));
});

test('Published site copy and llms.txt match the real catalogue size', () => {
  const texts = books.filter(b => b.kind !== 'presentation').length;
  const presentations = books.length - texts;
  const home = fs.readFileSync('dist/index.html', 'utf8');
  assert.ok(home.includes(`${books.length} texts and presentations (${texts} texts and ${presentations} research presentations)`));
  assert.doesNotMatch(home, /\{\{LIBRARY_/);
  const textCounts = [...home.matchAll(/(\d{3,}) (?:sacred, philosophical(?: and esoteric)?|wisdom) texts/g)];
  assert.ok(textCounts.length > 0);
  for (const [, count] of textCounts) assert.equal(Number(count), texts);
  const llms = fs.readFileSync('dist/llms.txt', 'utf8');
  assert.ok(llms.includes(`${books.length} records: ${texts} texts and ${presentations} research presentations`));
  assert.ok(llms.includes('## Library'));
  assert.ok(llms.trim().endsWith('Sitemap: https://acuity.institute/sitemap.xml'));
});

test('No public build output carries Dropbox intake links', () => {
  for (const file of fs.readdirSync('dist', {recursive: true})) {
    if (!/\.(html|json|js|txt|xml)$/.test(file)) continue;
    assert.doesNotMatch(fs.readFileSync(path.join('dist', file), 'utf8'), /dropbox\.com|rlkey=/i, file);
  }
});
