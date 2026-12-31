import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildLibrarySql } from '../scripts/build-library-sql.mjs';
import { createLibrarianApi } from '../src/librarian/api.mjs';

async function invoke(handler, rawPath) {
  const url = new URL(rawPath, 'https://acuity.institute');
  let statusCode = 200;
  const headers = {};
  let body = '';
  const req = {
    method: 'GET',
    url: rawPath,
    headers: { origin: 'https://acuity.institute' },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const res = {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) headers[k.toLowerCase()] = v;
    },
    end(chunk) {
      if (chunk) body += String(chunk);
    },
  };
  await handler(req, res, url.pathname, url);
  return { status: statusCode, headers, data: JSON.parse(body) };
}

test('SQLite FTS5 mirror compiles all Library records and serves search, record, era, and stats APIs', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acuity-sql-test-'));
  const sqlitePath = path.join(tmpDir, 'catalogue.sqlite');
  const root = process.cwd();
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'src/data/libraryCatalogue.json'), 'utf8'));

  try {
    const built = buildLibrarySql({ root, outPath: sqlitePath });
    assert.equal(built.count, catalogue.length);
    assert.ok(fs.existsSync(sqlitePath));

    const handler = createLibrarianApi(sqlitePath);

    const matches = handler.lookupForChat('How do different traditions think about stillness?');
    assert.ok(matches.length >= 2 && matches.length <= 4);
    assert.equal(new Set(matches.map(record => record.collection)).size, matches.length);
    assert.ok(matches.some(record => record.title.includes('Yoga Sutras')));
    const philokalia = handler.lookupForChat('Philokalia stillness').find(record => record.id === 'philokalia-greek-athens-1893');
    assert.ok(philokalia, 'A named search finds the Philokalia edition');
    assert.match(handler.lookupForChat('What is this about?', philokalia.id)[0].description, /stillness/i);
    assert.equal(handler.lookupForChat('What is this about?', 'tao-te-ching-legge')[0].title, 'Tao Te Ching');
    assert.deepEqual(handler.lookupForChat('What is this about?'), []);

    const stats = await invoke(handler, '/api/librarian/stats');
    assert.equal(stats.status, 200);
    assert.equal(stats.data.totals.total, catalogue.length);

    const search = await invoke(handler, '/api/librarian/search?q=stoic&limit=5');
    assert.equal(search.status, 200);
    assert.ok(search.data.records.length > 0);
    assert.ok(search.data.records.every(r => r.pageUrl.startsWith('https://acuity.institute/library/')));

    const tao = await invoke(handler, '/api/librarian/record/tao-te-ching-legge');
    assert.equal(tao.status, 200);
    assert.equal(tao.data.title, 'Tao Te Ching');
    assert.ok(tao.data.description.length > 100);

    const badSlug = await invoke(handler, '/api/librarian/record/..%2Fetc%2Fpasswd');
    assert.equal(badSlug.status, 400);

    const era = await invoke(handler, '/api/librarian/era?period=classical&mode=content&limit=5');
    assert.equal(era.status, 200);
    assert.equal(era.data.period, 'classical');
    assert.ok(era.data.records.length > 0);

    const injection = await invoke(handler, '/api/librarian/search?q=' + encodeURIComponent('"; DROP TABLE records; --'));
    assert.equal(injection.status, 200);
    assert.ok(Array.isArray(injection.data.records));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
