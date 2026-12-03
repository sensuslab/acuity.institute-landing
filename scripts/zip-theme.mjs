// Package the Acuity Ghost theme for upload (Ghost Admin → Settings → Design → Change theme → Upload).
// Output: dist/ghost/acuity-theme.zip. The staging/production Ghost image also bakes this theme in.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const themeDir = path.join(root, 'ghost/themes/acuity');
const outDir = path.join(root, 'dist/ghost');
const zip = new JSZip();
async function add(dir, prefix) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await add(full, prefix + entry.name + '/');
    else zip.file(prefix + entry.name, await fs.readFile(full));
  }
}
await add(themeDir, 'acuity/');
await fs.mkdir(outDir, { recursive: true });
const file = path.join(outDir, 'acuity-theme.zip');
await fs.writeFile(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log('Wrote ' + path.relative(root, file));
