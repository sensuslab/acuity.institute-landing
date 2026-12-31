import fs from 'node:fs';
import { build } from 'esbuild';
import { withBrandIcons } from './apply-brand-icons.mjs';
import { ORIGIN, TEMPLATE_DATE, bookPath, categoryHubs, isPublicSourceUrl, lastmodFor, llmsSection, pageTexts, renderBookPage, renderHubPage, renderIndexBody, validateSlugs } from './library-seo.mjs';
const books = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
const categories = JSON.parse(fs.readFileSync('src/data/libraryCategories.json', 'utf8'));
const registry = fs.existsSync('content/library-r2-registry.json') ? JSON.parse(fs.readFileSync('content/library-r2-registry.json', 'utf8')) : {assets: []};
const verifiedAt = new Map(registry.assets.map(asset => [asset.sha256, asset.verifiedAt]));
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const pageMetadata = JSON.parse(fs.readFileSync('src/data/pageMetadata.json', 'utf8'));
const indexPage = {
  path: '/library/',
  title: pageMetadata['/library/'].title,
  description: pageMetadata['/library/'].description,
  social: {
    ogImage: ORIGIN + '/social/acuity-library-v2-og-1200x630.png',
    twitterImage: ORIGIN + '/social/acuity-library-v2-x-1200x600.png',
    alt: `A library for the enquiring mind. The Acuity Open Library offers ${books.length.toLocaleString('en')} free texts and presentations, PDF, EPUB, audio, timeline and Atlas of Ages.`,
  },
};
const timelinePage = pageMetadata['/library/timeline/'];
validateSlugs(books);
const {hubs, byKey} = categoryHubs(books, categories);
const texts = pageTexts(books);

let html = fs.readFileSync('dist/index.html', 'utf8');
// The homepage graph includes FAQ and Acuity.Agent entities that do not belong on the library page.
const homeGraph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1].replace(/<\\\//g, '</'));
const baseGraph = {'@context':'https://schema.org','@graph':homeGraph['@graph'].filter(node => node['@id'] === 'https://acuity.institute/#organization' || node['@id'] === 'https://acuity.institute/#website')};
html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(baseGraph).replace(/</g,'\\u003c')}</script>`)
  .replace(/(<meta (?:property="og:image(?::secure_url)?"|name="twitter:image") content=")[^"]*/g, '$1https://acuity.institute/og.png')
  .replace(/(<meta property="og:image:type" content=")[^"]*/, '$1image/png')
  .replace(/(<meta (?:property="og:image:alt"|name="twitter:image:alt") content=")[^"]*/g, '$1Acuity Institute: Pathways to wisdom.');
function writeLibraryPage({path, title, description, social}, body, structured) {
  const canonical = ORIGIN + path;
  let page = html.replace(/<title>.*?<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_match, tag) => tag + escape(description))
    .replace(/(<link rel="canonical" href=")[^"]*/, (_match, tag) => tag + canonical)
    .replace(/(<meta property="og:url" content=")[^"]*/, (_match, tag) => tag + canonical)
    .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*/g, (_match, tag) => tag + escape(title))
    .replace(/(<meta (?:property="og:description"|name="twitter:description") content=")[^"]*/g, (_match, tag) => tag + escape(description))
    .replace(/<div id="root">[\s\S]*?<\/div>/, () => `<div id="root">${body}</div>`)
    .replace('</head>', () => `<script type="application/ld+json">${JSON.stringify(structured).replace(/</g,'\\u003c')}</script></head>`);
  if (social) {
    page = page
      .replace(/(<meta property="og:image(?::secure_url)?" content=")[^"]*/g, (_match, tag) => tag + social.ogImage)
      .replace(/(<meta name="twitter:image" content=")[^"]*/, (_match, tag) => tag + social.twitterImage)
      .replace(/(<meta (?:property="og:image:alt"|name="twitter:image:alt") content=")[^"]*/g, (_match, tag) => tag + escape(social.alt));
  }
  fs.mkdirSync(`dist${path}`, {recursive: true});
  fs.writeFileSync(`dist${path}index.html`, withBrandIcons(page, 'library'));
}

// React replaces the crawlable catalogue and the timeline's reading fallback on mount.
const structured = {'@context':'https://schema.org','@type':'CollectionPage','@id':'https://acuity.institute/library/#collection',url:'https://acuity.institute/library/',name:'Acuity Open Library',description:indexPage.description,
  isPartOf:{'@id':'https://acuity.institute/#website'},publisher:{'@id':'https://acuity.institute/#organization'},
  hasPart:hubs.filter(h=>h.depth===0).map(h=>({'@type':'CollectionPage',name:h.label,url:ORIGIN+h.path})),
  mainEntity:{'@type':'ItemList',numberOfItems:books.length,itemListElement:books.map((book,i)=>({'@type':'ListItem',position:i+1,url:ORIGIN+bookPath(book),name:book.title}))}};
writeLibraryPage(indexPage, renderIndexBody(books, {hubs, description: indexPage.description}), structured);
writeLibraryPage(timelinePage, `<main id="main" class="home-fallback" tabindex="-1">
<p><a href="/library/">Acuity Open Library</a></p>
<h1>${escape(timelinePage.name)}</h1>
<p>${escape(timelinePage.description)}</p>
<p><a href="/library/timeline/?layout=journey&amp;view=content">Journey through time</a> in the immersive timeline.</p>
<noscript><p>Enable JavaScript to use the interactive timeline.</p></noscript>
</main>`, {
  '@context': 'https://schema.org', '@type': 'WebPage',
  url: ORIGIN + timelinePage.path, name: timelinePage.name, description: timelinePage.description,
  isPartOf: {'@id': structured['@id']},
});
await build({ entryPoints: ['src/components/libraryArticle.ts'], bundle: true, format: 'esm', minify: true, outfile: 'dist/library/share.js' });
fs.copyFileSync('src/components/libraryShare.css', 'dist/library/share.css');
await build({ entryPoints: ['src/components/librarian/librarianLauncher.ts'], bundle: true, format: 'esm', minify: true, outfile: 'dist/library/librarian-launcher.js' });

// One server-rendered page per record, plus collection hubs.
const sitemapEntries = [];
for (const book of books) {
  const lastmod = lastmodFor(book, verifiedAt);
  fs.mkdirSync(`dist${bookPath(book)}`, {recursive:true});
  fs.writeFileSync(`dist${bookPath(book)}index.html`, withBrandIcons(renderBookPage(book, {books, texts, byKey, lastmod}), 'library'));
  sitemapEntries.push({path: bookPath(book), lastmod});
}
for (const hub of hubs) {
  fs.mkdirSync(`dist${hub.path}`, {recursive:true});
  fs.writeFileSync(`dist${hub.path}index.html`, withBrandIcons(renderHubPage(hub, {hubs, texts, byKey, books}), 'library'));
  sitemapEntries.push({path: hub.path, lastmod: [TEMPLATE_DATE, ...hub.books.map(b => lastmodFor(b, verifiedAt))].sort().at(-1)});
}
// Editorial JSON sidecars are build inputs (compiled into the catalogue above); some carry
// private intake provenance, so they are not published alongside the site.
if (fs.existsSync('dist/library/books')) for (const file of fs.readdirSync('dist/library/books', {recursive:true})) if (String(file).endsWith('.json')) fs.rmSync(`dist/library/books/${file}`);
const leaked = [...fs.readdirSync('dist/library', {recursive:true})].filter(f => /\.(html|json)$/.test(f)).some(f => /dropbox\.com|rlkey=/i.test(fs.readFileSync(`dist/library/${f}`, 'utf8')));
if (leaked || books.some(b => b.sourceUrl && !isPublicSourceUrl(b.sourceUrl))) throw new Error('Access-bearing source URL reached generated Library pages');

const libraryLastmod = [TEMPLATE_DATE, ...sitemapEntries.map(entry => entry.lastmod)].sort().at(-1);
const urls = [{path:'/', lastmod: libraryLastmod}, {path:indexPage.path, lastmod: libraryLastmod}, {path:timelinePage.path}, {path:'/about/'}, {path:'/privacy/'}, ...sitemapEntries];
fs.writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u=>`<url><loc>${ORIGIN}${escape(u.path)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
if (fs.existsSync('dist/llms.txt')) {
  const llms = fs.readFileSync('dist/llms.txt', 'utf8');
  fs.writeFileSync('dist/llms.txt', llms.includes('\nSitemap:') ? llms.replace('\nSitemap:', llmsSection(books, hubs) + '\nSitemap:') : llms + llmsSection(books, hubs));
}
console.log(`Generated library index, ${books.length} record pages, ${hubs.length} collection hubs and a sitemap of ${urls.length} URLs.`);

// Serve the matching decoder/font assets locally, including support for future scanned editions.
for (const dir of ['standard_fonts', 'cmaps', 'wasm']) {
  fs.cpSync(`node_modules/pdfjs-dist/${dir}`, `dist/pdfjs/${dir}`, {recursive:true});
}
fs.copyFileSync('node_modules/pdfjs-dist/LICENSE','dist/pdfjs/LICENSE');
