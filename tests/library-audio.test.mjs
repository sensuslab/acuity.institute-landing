import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import { parseHTML } from 'linkedom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import {
  attachLibraryAudio,
  parseCsv,
  parsePlaylistChapters,
  parseYoutubeMedia,
} from '../scripts/library-audio.mjs';
import { publicLibraryCatalogue } from '../scripts/library-public-catalogue.mjs';

const books = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
const [audioHeader, ...audioRows] = parseCsv(fs.readFileSync('content/library-audio.csv', 'utf8'));
const [idColumn, typeColumn, urlColumn] = ['id', 'media_type', 'youtube_url'].map(name => audioHeader.indexOf(name));
// Staged companions (content/library-audio-pending.csv) count as curated once their record exists.
const pendingAudioPath = 'content/library-audio-pending.csv';
if (fs.existsSync(pendingAudioPath)) {
  const catalogueIds = new Set(books.map(book => book.id));
  const [pendingHeader, ...pendingRows] = parseCsv(fs.readFileSync(pendingAudioPath, 'utf8'));
  const pendingIdColumn = pendingHeader.indexOf('id');
  for (const row of pendingRows) {
    if (!catalogueIds.has(row[pendingIdColumn])) continue;
    audioRows.push(audioHeader.map(name => row[pendingHeader.indexOf(name)] ?? ''));
  }
}
const playableRows = audioRows.filter(row => row[urlColumn]);

async function importTsModule(entryPoint) {
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    loader: { '.css': 'empty' },
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}

async function loadComponent(entryPoint, name) {
  const outfile = path.resolve(`node_modules/.cache/audio-test-${name}.cjs`);
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    packages: 'external',
    loader: { '.css': 'empty' },
  });
  return createRequire(import.meta.url)(outfile).default;
}

test('CSV parser, YouTube parser and playlist chapter parser handle quotes, pipes and fallbacks', () => {
  const rows = parseCsv('a,b,c\n1,"hello, ""world""",ok\r\n2,plain,done\n\n');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['1', 'hello, "world"', 'ok']);

  assert.deepEqual(
    parseYoutubeMedia('audiobook_single', 'https://www.youtube.com/watch?v=JTr4YK4hLO8'),
    { youtubeUrl: 'https://www.youtube.com/watch?v=JTr4YK4hLO8', videoId: 'JTr4YK4hLO8' },
  );
  assert.deepEqual(
    parseYoutubeMedia('audiobook_playlist', 'https://www.youtube.com/playlist?list=PLRP3YrlnVTgvs8ITleag9WyAMa2CODXTf'),
    { youtubeUrl: 'https://www.youtube.com/playlist?list=PLRP3YrlnVTgvs8ITleag9WyAMa2CODXTf', playlistId: 'PLRP3YrlnVTgvs8ITleag9WyAMa2CODXTf' },
  );
  assert.throws(() => parseYoutubeMedia('audiobook_single', 'https://example.com/watch?v=JTr4YK4hLO8'), /HTTPS YouTube URL/);
  assert.throws(() => parseYoutubeMedia('audiobook_single', 'https://www.youtube.com/watch?v=short'), /video ID/);
  assert.throws(() => parseYoutubeMedia('audiobook_playlist', 'https://www.youtube.com/watch?v=JTr4YK4hLO8'), /playlist ID/);

  const chapters = parsePlaylistChapters(
    '1. 2ND BARUCH | Full Audiobook | Text (https://www.youtube.com/watch?v=Hz7tqlRmW5Y) | 2. None (https://www.youtube.com/watch?v=4q96K3uq1Ug)',
  );
  assert.deepEqual(chapters, [
    { index: 1, title: '2ND BARUCH | Full Audiobook | Text', videoId: 'Hz7tqlRmW5Y' },
    { index: 2, title: 'Part 2', videoId: '4q96K3uq1Ug' },
  ]);
});

test('attachLibraryAudio enriches valid items, preserves capabilities/assets and rejects bad rows', () => {
  const sampleBooks = [
    { id: 'book-a', kind: 'book', assets: [{ format: 'pdf', sha256: 'a'.repeat(64) }], capabilities: { pdf: true, ebook: false, present: true } },
    { id: 'pres-1', kind: 'presentation', assets: [], capabilities: { pdf: true, ebook: false, present: true } },
  ];
  const header = 'id,media_type,youtube_url,youtube_title,channel,duration,playlist_video_count,match_confidence,notes,playlist_chapters';
  const enriched = attachLibraryAudio({
    books: sampleBooks,
    csvText: `${header}\nbook-a,audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,Tao Te Ching,Smile33,1:42:47,,high,Verified,\npres-1,not_applicable_presentation,,,,,,,,`,
  });
  assert.equal(enriched[0].audio.videoId, 'JTr4YK4hLO8');
  assert.deepEqual(enriched[0].capabilities, sampleBooks[0].capabilities);
  assert.deepEqual(enriched[0].assets, sampleBooks[0].assets);
  assert.equal(enriched[1].audio, undefined);

  assert.throws(() => attachLibraryAudio({
    books: sampleBooks,
    csvText: `${header}\nmissing-id,audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,Title,Chan,1:00,,,,`,
  }), /unknown library record/);
  assert.throws(() => attachLibraryAudio({
    books: sampleBooks,
    csvText: `${header}\npres-1,audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,Title,Chan,1:00,,,,`,
  }), /presentations cannot carry/);
  assert.throws(() => attachLibraryAudio({
    books: sampleBooks,
    csvText: `${header}\nbook-a,audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,Title,Chan,1:00,,,,\nbook-a,none_found,,,,,,,,`,
  }), /Duplicate audio CSV id/);
});

test('Compiled libraryCatalogue.json matches curated audio/explainer records and playlist counts', () => {
  const compiledAudio = new Map(books.filter(book => book.audio).map(book => [
    book.id, { mediaType: book.audio.mediaType, url: book.audio.youtubeUrl },
  ]));
  const curatedAudio = new Map(playableRows.map(row => [
    row[idColumn], { mediaType: row[typeColumn], url: row[urlColumn] },
  ]));
  assert.deepEqual(compiledAudio, curatedAudio);
  assert.equal(books.filter(b => b.kind === 'presentation' && b.audio).length, 0);

  assert.equal(books.find(b => b.id === 'geneva-bible').audio.chapters.length, 80);
  assert.equal(books.find(b => b.id === 'world-english-bible-classic').audio.chapters.length, 70);
  const symphonia = books.find(b => b.id === 'symphonia-hildegard-riesencodex').audio;
  assert.equal(symphonia.chapters.length, 8);
  assert.equal(symphonia.chapters[3].title, 'Part 4');
});

test('Public catalogue, validatePublicLibrary, mergeBundledAudio and filterBooks support audio', async () => {
  const { validatePublicLibrary } = await importTsModule('src/data/publicLibrary.ts');
  const { filterBooks, mergeBundledAudio } = await importTsModule('src/data/library.ts');

  assert.equal(filterBooks('', 'All collections', 'audio').length, playableRows.length);
  assert.equal(filterBooks('', 'All collections', 'audiobook').length,
    playableRows.filter(row => ['audiobook_single', 'audiobook_playlist'].includes(row[typeColumn])).length);

  const shaPdf = 'a'.repeat(64);
  const shaEpub = 'b'.repeat(64);
  const tao = books.find(b => b.id === 'tao-te-ching-legge');
  const pubInput = {
    version: 1,
    release: 'test',
    createdAt: '2026-12-01',
    assets: [
      { sha256: shaPdf, format: 'pdf', bytes: 100, key: `library/assets/${shaPdf}.pdf`, visibility: 'public', role: 'source', recordIds: [tao.id] },
      { sha256: shaEpub, format: 'epub', bytes: 100, key: `library/assets/${shaEpub}.epub`, visibility: 'public', role: 'source', recordIds: [tao.id] },
    ],
    books: [{
      ...tao,
      assets: [
        { format: 'pdf', sha256: shaPdf, bytes: 100 },
        { format: 'epub', sha256: shaEpub, bytes: 100 },
      ],
    }],
  };
  const exported = publicLibraryCatalogue(pubInput);
  assert.equal(exported.books[0].audio.videoId, tao.audio.videoId);

  const validated = validatePublicLibrary({ version: 1, books: exported.books });
  assert.equal(validated.books[0].audio.videoId, tao.audio.videoId);

  const broken = structuredClone({ version: 1, books: exported.books });
  broken.books[0].audio.videoId = 'bad';
  assert.throws(() => validatePublicLibrary(broken), /Invalid public audio/);

  const merged = mergeBundledAudio([{ id: tao.id }, { id: 'custom-remote', audio: { ...tao.audio, title: 'Remote' } }], books);
  assert.equal(merged[0].audio.videoId, tao.audio.videoId);
  assert.equal(merged[1].audio.title, 'Remote');
});

test('AudioPlayerModal renders privacy-enhanced embeds, playlist chapters, explainer notices and empty state', async () => {
  const AudioPlayerModal = await loadComponent('src/components/AudioPlayerModal.tsx', 'modal');
  assert.equal(renderToStaticMarkup(createElement(AudioPlayerModal, { book: undefined, onClose: () => {} })), '');

  const tao = books.find(b => b.id === 'tao-te-ching-legge');
  const singleHtml = renderToStaticMarkup(createElement(AudioPlayerModal, { book: tao, onClose: () => {}, onOpenBook: () => {} }));
  assert.match(singleHtml, /https:\/\/www\.youtube-nocookie\.com\/embed\/JTr4YK4hLO8\?autoplay=1&amp;rel=0/);
  assert.match(singleHtml, /Open on YouTube/);
  assert.match(singleHtml, /Audiobook/);

  const geneva = books.find(b => b.id === 'geneva-bible');
  const playlistHtml = renderToStaticMarkup(createElement(AudioPlayerModal, { book: geneva, onClose: () => {} }));
  assert.match(playlistHtml, /https:\/\/www\.youtube-nocookie\.com\/embed\/videoseries\?list=PLRP3YrlnVTgvs8ITleag9WyAMa2CODXTf/);
  assert.match(playlistHtml, /Browse playlist chapters \(80\)/);

  const explainerBook = books.find(b => b.id === 'the-dragons-of-eden');
  const explainerHtml = renderToStaticMarkup(createElement(AudioPlayerModal, { book: explainerBook, onClose: () => {} }));
  assert.match(explainerHtml, /Explainer video/);
  assert.match(explainerHtml, /No full audiobook recording is currently available/);
});

test('LibraryPage cards expose Audio version available, Explainer video available, and omit items without audio', async t => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    location: { href: 'https://acuity.institute/library/', search: '', hash: '' },
    localStorage: { getItem: () => 'seen' },
  };
  t.after(() => {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  });
  const LibraryPage = await loadComponent('src/components/LibraryPage.tsx', 'library-page');
  const html = renderToStaticMarkup(createElement(StaticRouter, { location: '/library/' }, createElement(LibraryPage)));
  const doc = parseHTML(html).document;

  const cards = [...doc.querySelectorAll('.library-card')];
  const cardByTitle = title => cards.find(c => c.querySelector('h3 button')?.textContent === title);

  const taoCard = cardByTitle('Tao Te Ching');
  assert.ok(taoCard.querySelector('.library-audio-badge'));
  assert.equal(taoCard.querySelector('.library-audio-badge').textContent.trim(), 'Audio version available');

  const dragonsCard = cardByTitle('The Dragons of Eden');
  assert.ok(dragonsCard.querySelector('.library-audio-badge-explainer'));
  assert.equal(dragonsCard.querySelector('.library-audio-badge-explainer').textContent.trim(), 'Explainer video available');

  const quantumCard = cardByTitle('A Quantum Coherence Corpus');
  assert.equal(quantumCard.querySelector('.library-audio-badge'), null);
});

test('Timeline index, Atlas of Ages, Journey through time and Cover timeline carry audio badges', async () => {
  const Timeline = await loadComponent('src/pages/LibraryTimelinePage.tsx', 'timeline-page');
  const open = params => parseHTML(
    renderToStaticMarkup(createElement(StaticRouter, { location: '/library/timeline/?' + new URLSearchParams(params) }, createElement(Timeline))),
  ).document;

  const indexDoc = open({ view: 'content', q: 'Tao Te Ching' });
  assert.ok(indexDoc.querySelector('.timeline-entry .timeline-audio-badge'));
  assert.equal(indexDoc.querySelector('.timeline-entry .timeline-audio-badge').textContent.trim(), 'Audio version available');

  const atlasDoc = open({ layout: 'atlas', view: 'content', q: 'Tao Te Ching' });
  assert.ok(atlasDoc.querySelector('.ages-shelf-track .ages-audio-badge'));
  assert.equal(atlasDoc.querySelector('.ages-shelf-track .ages-audio-badge').textContent.trim(), 'Audio version available');

  const journeyDoc = open({ layout: 'journey', view: 'content', period: 'antiquity', q: 'Tao Te Ching' });
  assert.ok(journeyDoc.querySelector('.journey-books .journey-audio-badge'));
  assert.equal(journeyDoc.querySelector('.journey-books .journey-audio-badge').textContent.trim(), 'Audio version available');

  const coverDoc = open({ layout: 'covers', view: 'content', period: 'antiquity', q: 'Tao Te Ching' });
  assert.ok(coverDoc.querySelector('.cover-pin .cover-pin-audio'));
  assert.match(coverDoc.querySelector('.cover-pin').getAttribute('aria-label'), /Audio version available/);
});

test('Generated static SEO record page includes embedded audio player and YouTube links', () => {
  const html = fs.readFileSync('dist/library/tao-te-ching-legge/index.html', 'utf8');
  assert.ok(html.includes('/library/?book=tao-te-ching-legge&amp;audio=1'));
  assert.ok(html.includes('https://www.youtube.com/watch?v=JTr4YK4hLO8'));
  assert.match(html, /Listen to audio version/);
});

test('All curated books have timeline research records and synced manifest columns', async () => {
  const catalogue = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
  const atlas = JSON.parse(fs.readFileSync('src/data/libraryTimelineAtlas.json', 'utf8'));
  const editions = JSON.parse(fs.readFileSync('src/data/libraryTimelineEditions.json', 'utf8'));
  const researchIds = new Set([...atlas.map(b => b.id), ...editions.map(b => b.id)]);
  const bookRecords = catalogue.filter(b => b.kind === 'book');
  const missingBooks = bookRecords.filter(b => !researchIds.has(b.id));
  assert.equal(missingBooks.length, 0, `Missing timeline research records: ${missingBooks.map(b => b.id).join(', ')}`);

  const { parseCsv } = await import('../scripts/library-audio.mjs');
  const { MANIFEST_COLUMNS } = await import('../scripts/library-manifest.mjs');
  const csvText = fs.readFileSync('content/library-manifest.csv', 'utf8');
  const [headerRow, ...dataRows] = parseCsv(csvText);
  assert.equal(dataRows.length, catalogue.length);
  assert.equal(headerRow.length, MANIFEST_COLUMNS.length);
  assert.ok(headerRow.includes('has_audio'));
  assert.ok(headerRow.includes('timeline_status'));
  const colIndex = Object.fromEntries(headerRow.map((h, i) => [h, i]));
  const taoRow = dataRows.find(r => r[colIndex.id] === 'tao-te-ching-legge');
  assert.equal(taoRow?.[colIndex.has_audio], 'true');
  assert.equal(taoRow?.[colIndex.audio_media_type], 'audiobook_single');
  assert.ok(taoRow?.[colIndex.audio_youtube_url]);
  assert.ok(taoRow?.[colIndex.timeline_status]);
  assert.ok(dataRows.some(r => Boolean(r[colIndex.original_filename])));
});

test('mergeCatalogueWithBundled recovers missing records and audio metadata from bundled catalogue', async () => {
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const out = '.tmp-test-merge.mjs';
  await esbuild.build({
    entryPoints: ['src/data/library.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    logLevel: 'silent',
  });
  try {
    const mod = await import(`${pathToFileURL(fs.realpathSync(out)).href}?t=${Date.now()}`);
    const bundled = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
    const partialRemote = bundled
      .filter(b => b.id !== 'the-secret-doctrine-vol-4')
      .map(b => (b.id === 'tao-te-ching-legge' ? { ...b, audio: undefined } : b));
    const merged = mod.mergeCatalogueWithBundled(partialRemote, bundled);
    assert.equal(merged.books.length, bundled.length);
    assert.ok(merged.books.some(b => b.id === 'the-secret-doctrine-vol-4'));
    const tao = merged.books.find(b => b.id === 'tao-te-ching-legge');
    assert.ok(tao?.audio);
    assert.ok(Array.isArray(merged.categories) && merged.categories.length > 0);
  } finally {
    fs.rmSync(out, { force: true });
  }
});

test('Cover timeline All time includes all records and experiential views expose search controls', async () => {
  const Timeline = await loadComponent('src/pages/LibraryTimelinePage.tsx', 'timeline-page-alignment');
  const open = params => parseHTML(
    renderToStaticMarkup(createElement(StaticRouter, { location: '/library/timeline/?' + new URLSearchParams(params) }, createElement(Timeline))),
  ).document;
  const catalogue = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));

  const coversAll = open({ layout: 'covers', scope: 'all' });
  assert.equal(coversAll.querySelectorAll('.cover-pin').length, catalogue.length);

  const atlasDoc = open({ layout: 'atlas', view: 'content' });
  assert.ok(atlasDoc.querySelector('.ages-search input[type="search"]'));
  assert.ok(atlasDoc.querySelector('.ages-undated-btn'));
  assert.ok(atlasDoc.querySelector('.journey-layout-toggle'));

  const journeyDoc = open({ layout: 'journey', view: 'content' });
  assert.ok(journeyDoc.querySelector('.journey-all-works'));
  assert.match(journeyDoc.querySelector('.journey-all-works')?.textContent || '', new RegExp(`Search all ${catalogue.length.toLocaleString('en-US')}`));
});

test('First-time LibraryWalkthrough covers Browse, Read, Save, Companions and Explore views', async () => {
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const out = '.tmp-test-walkthrough.mjs';
  await esbuild.build({
    entryPoints: ['src/components/LibraryWalkthrough.tsx'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react-router-dom', 'lucide-react'],
    outfile: out,
    logLevel: 'silent',
  });
  try {
    const mod = await import(`${pathToFileURL(fs.realpathSync(out)).href}?t=${Date.now()}`);
    const Walkthrough = mod.LibraryWalkthrough || mod.default;
    const html = renderToStaticMarkup(
      createElement(
        StaticRouter,
        { location: '/library/' },
        createElement(Walkthrough, { onClose: () => {}, onPractice: () => {}, onTryAudio: () => {} }),
      ),
    );
    const { document } = parseHTML(html);
    const tabs = [...document.querySelectorAll('.walkthrough-steps button')].map(el => el.textContent?.trim());
    assert.equal(tabs.length, 5);
    for (const label of ['Browse', 'Read', 'Save', 'Companions', 'Explore']) {
      assert.ok(tabs.some(t => t?.includes(label)), `Walkthrough missing step tab: ${label} (tabs: ${tabs.join(', ')})`);
    }
    assert.match(html, /visual overviews/i);
    assert.match(html, /audio recordings/i);
    assert.match(html, /Audiobook/i);
    assert.match(html, /Audio &amp; explainer/i);

    const walkthroughSource = fs.readFileSync('src/components/LibraryWalkthrough.tsx', 'utf8');
    for (const view of ['atlas', 'journey', 'timeline']) {
      const publicPath = `public/library/timeline-art/walkthrough-${view}.webp`;
      const distPath = `dist/library/timeline-art/walkthrough-${view}.webp`;
      assert.ok(fs.existsSync(publicPath) && fs.statSync(publicPath).size > 0, `Missing screenshot: ${publicPath}`);
      assert.ok(fs.existsSync(distPath) && fs.statSync(distPath).size > 0, `Missing built screenshot: ${distPath}`);
      assert.ok(walkthroughSource.includes(`/library/timeline-art/walkthrough-${view}.webp`));
    }
  } finally {
    fs.rmSync(out, { force: true });
  }
});
