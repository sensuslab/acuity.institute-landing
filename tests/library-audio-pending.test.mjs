import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { attachLibraryAudio, mergePendingLibraryAudio, parseCsv } from '../scripts/library-audio.mjs';

const curatedText = fs.readFileSync('content/library-audio.csv', 'utf8');
const pendingText = fs.readFileSync('content/library-audio-pending.csv', 'utf8');
const books = JSON.parse(fs.readFileSync('src/data/libraryCatalogue.json', 'utf8'));
const [pendingHeader, ...pendingRows] = parseCsv(pendingText);
const col = Object.fromEntries(pendingHeader.map((name, i) => [name, i]));
const pending = pendingRows.map(row => Object.fromEntries(pendingHeader.map((name, i) => [name, row[i]])));
const PLAYABLE = new Set(['audiobook_single', 'audiobook_playlist', 'explainer_overview']);

const header = 'id,source_sha256,media_type,youtube_url,youtube_title,channel,duration,match_confidence,notes';
const sha = 'a'.repeat(64);
const fakeBook = { id: 'new-book', kind: 'book', assets: [{ format: 'epub', sha256: sha }] };
const baseCsv = 'id,media_type,youtube_url,youtube_title,channel,duration,playlist_video_count,match_confidence,notes,playlist_chapters\r\n';

test('Pending audio CSV covers the 330 approved expansion books with valid rows', () => {
  assert.equal(pending.length, 330);
  assert.equal(new Set(pending.map(r => r.id)).size, 330);
  assert.equal(new Set(pending.map(r => r.source_sha256)).size, 330);
  const counts = {};
  for (const r of pending) counts[r.media_type] = (counts[r.media_type] || 0) + 1;
  assert.deepEqual(counts, { audiobook_single: 113, explainer_overview: 32, none_found: 185 });
  for (const r of pending) {
    assert.match(r.source_sha256, /^[a-f0-9]{64}$/, r.id);
    assert.equal(r.kind, 'book', r.id);
    if (PLAYABLE.has(r.media_type)) {
      assert.match(r.youtube_url, /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/, r.id);
      assert.ok(r.youtube_title.trim() && r.channel.trim(), r.id);
      assert.ok(['high', 'medium'].includes(r.match_confidence), r.id);
    } else {
      assert.equal(r.youtube_url, '', r.id);
    }
  }
  const curatedIds = new Set(parseCsv(curatedText).slice(1).map(r => r[0]));
  assert.equal(pending.filter(r => curatedIds.has(r.id)).length, 0);
});

test('Pending rows wait while their Library record is absent and leave the curated CSV untouched', () => {
  const merged = mergePendingLibraryAudio({ books, csvText: curatedText, pendingCsvText: pendingText });
  const present = new Set(books.map(b => b.id));
  assert.equal(merged.applied.length, pending.filter(r => present.has(r.id)).length);
  assert.equal(merged.waiting.length, pending.filter(r => !present.has(r.id)).length);
  if (!merged.applied.length) assert.equal(merged.csvText, curatedText);
});

test('Pending rows attach once the record exists, matching the source SHA-256', () => {
  const pendingCsv = `${header}\nnew-book,${sha},audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,"Title, with comma",Channel,1:00:00,medium,Note\n`;
  const merged = mergePendingLibraryAudio({ books: [fakeBook], csvText: baseCsv, pendingCsvText: pendingCsv });
  assert.deepEqual(merged.applied, ['new-book']);
  assert.deepEqual(merged.waiting, []);
  assert.ok(merged.csvText.includes('\r\n'), 'preserves CRLF line endings');
  const [book] = attachLibraryAudio({ books: [fakeBook], csvText: merged.csvText });
  assert.equal(book.audio.mediaType, 'audiobook_single');
  assert.equal(book.audio.videoId, 'JTr4YK4hLO8');
  assert.equal(book.audio.title, 'Title, with comma');
  assert.equal(book.audio.matchConfidence, 'medium');

  const waiting = mergePendingLibraryAudio({ books: [], csvText: baseCsv, pendingCsvText: pendingCsv });
  assert.deepEqual(waiting.waiting, ['new-book']);
  assert.equal(waiting.csvText, baseCsv);
});

test('Explainer pending rows attach as explainer_overview companions', () => {
  const pendingCsv = `${header}\nnew-book,${sha},explainer_overview,https://www.youtube.com/watch?v=JTr4YK4hLO8,Overview,Channel,12:00,high,\n`;
  const merged = mergePendingLibraryAudio({ books: [fakeBook], csvText: baseCsv, pendingCsvText: pendingCsv });
  const [book] = attachLibraryAudio({ books: [fakeBook], csvText: merged.csvText });
  assert.equal(book.audio.mediaType, 'explainer_overview');
});

test('Pending audio validation rejects mismatched hashes, duplicates and malformed links', () => {
  const ok = `${header}\nnew-book,${sha},audiobook_single,https://www.youtube.com/watch?v=JTr4YK4hLO8,Title,Channel,1:00,high,\n`;
  const wrongSha = ok.replace(sha, 'b'.repeat(64));
  assert.throws(() => mergePendingLibraryAudio({ books: [fakeBook], csvText: baseCsv, pendingCsvText: wrongSha }), /does not match/);
  const dup = `${ok}new-book,${sha},none_found,,,,,,\n`;
  assert.throws(() => mergePendingLibraryAudio({ books: [], csvText: baseCsv, pendingCsvText: dup }), /Duplicate pending/);
  const badUrl = ok.replace('https://www.youtube.com/watch?v=JTr4YK4hLO8', 'https://example.com/watch?v=JTr4YK4hLO8');
  assert.throws(() => mergePendingLibraryAudio({ books: [], csvText: baseCsv, pendingCsvText: badUrl }), /HTTPS YouTube URL/);
  const curatedDup = `${baseCsv}new-book,none_found,,,,,,,,\r\n`;
  assert.throws(() => mergePendingLibraryAudio({ books: [fakeBook], csvText: curatedDup, pendingCsvText: ok }), /duplicates a curated/);
  const noneWithUrl = `${header}\nnew-book,${sha},none_found,https://www.youtube.com/watch?v=JTr4YK4hLO8,,,,,\n`;
  assert.throws(() => mergePendingLibraryAudio({ books: [], csvText: baseCsv, pendingCsvText: noneWithUrl }), /must not carry/);
});

test('Every staged companion whose record is in the catalogue is compiled into libraryCatalogue.json', () => {
  const byId = new Map(books.map(b => [b.id, b]));
  for (const r of pending) {
    const book = byId.get(r.id);
    if (!book) continue;
    assert.ok((book.assets || []).some(a => a.sha256 === r.source_sha256), `${r.id}: sha mismatch`);
    if (PLAYABLE.has(r.media_type)) {
      assert.ok(book.audio, `${r.id}: missing compiled audio`);
      assert.equal(book.audio.mediaType, r.media_type, r.id);
      assert.equal(book.audio.youtubeUrl, r.youtube_url, r.id);
    } else {
      assert.equal(book.audio, undefined, r.id);
    }
  }
});
