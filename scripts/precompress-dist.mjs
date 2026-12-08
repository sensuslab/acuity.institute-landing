import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = path.resolve('dist');
const MIN_BYTES = 1024;
const COMPRESSIBLE_EXT = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.xml', '.txt', '.wasm',
]);
const TEXT_EXT = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.xml', '.txt',
]);

let scanned = 0;
let brotliCount = 0;
let gzipCount = 0;
let rawBytes = 0;
let brotliBytes = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!COMPRESSIBLE_EXT.has(ext)) continue;
    const raw = fs.readFileSync(full);
    if (raw.length < MIN_BYTES) continue;

    scanned++;
    rawBytes += raw.length;

    const br = zlib.brotliCompressSync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
        [zlib.constants.BROTLI_PARAM_MODE]: TEXT_EXT.has(ext)
          ? zlib.constants.BROTLI_MODE_TEXT
          : zlib.constants.BROTLI_MODE_GENERIC,
      },
    });
    if (br.length < raw.length) {
      fs.writeFileSync(full + '.br', br);
      brotliCount++;
      brotliBytes += br.length;
    } else {
      brotliBytes += raw.length;
    }

    const gz = zlib.gzipSync(raw, { level: 9 });
    if (gz.length < raw.length) {
      fs.writeFileSync(full + '.gz', gz);
      gzipCount++;
    }
  }
}

if (fs.existsSync(DIST)) {
  walk(DIST);
  const savedPct = rawBytes > 0 ? ((1 - brotliBytes / rawBytes) * 100).toFixed(1) : '0.0';
  console.log(`Precompressed ${scanned} files (${brotliCount} .br, ${gzipCount} .gz); ${(rawBytes / 1024).toFixed(0)} KB -> ${(brotliBytes / 1024).toFixed(0)} KB Brotli (${savedPct}% smaller).`);
}
