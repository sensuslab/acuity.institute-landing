import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {compileSacredTexts,indexLibraryCategories,mergeSacredTexts} from './library-sacred-texts.mjs';
import { createAssetRegistry } from './library-asset-registry.mjs';
import { compileLibrary } from './library-catalogue.mjs';
import { hydrateLibraryImports } from './fetch-library-imports.mjs';
import { attachLibraryOverviews } from './library-overviews.mjs';
import { attachLibraryAudio, mergePendingLibraryAudio } from './library-audio.mjs';
import { applyLibraryMcpAccess, applyLibraryRightsDefaults, buildLibraryManifestCsv } from './library-manifest.mjs';
import { isPublicSourceUrl } from './library-seo.mjs';
import { buildReaderGuide } from './build-reader-guide.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = path.join(root,'content/library-r2-registry.json');
const localAssets = process.env.LIBRARY_ASSET_MODE === 'local';
if (!localAssets && !fs.existsSync(registryPath)) throw new Error('Missing verified R2 registry; restore it or explicitly use LIBRARY_ASSET_MODE=local for an offline import audit.');
const assetRegistry = !localAssets && fs.existsSync(registryPath) ? createAssetRegistry(JSON.parse(fs.readFileSync(registryPath,'utf8'))) : undefined;
if (!assetRegistry) await hydrateLibraryImports({root});
const read = (file,fallback) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : fallback;
const catalogue = path.join(root,'src/data/libraryCatalogue.json');
const manifestPath = path.join(root,'public/library/provenance.json');
const redirectsPath = path.join(root,'public/library/redirects.json');
const previous = read(catalogue,[]);
const editorialRegistry = assetRegistry ? {...assetRegistry,assets:assetRegistry.assets.filter(a=>!a.recordIds.some(id=>id.startsWith('atlas-')))} : undefined;
const result = await compileLibrary({assetRegistry:editorialRegistry, booksDir:path.join(root,'public/library/books'), categoryLabels:read(path.join(root,'public/library/categories.json'),{}),previousManifest:read(manifestPath,[])});
result.books = await attachLibraryOverviews({assetRegistry, books:result.books, publicDir:path.join(root,'public'),
  manifest:read(path.join(root,'content/library-overviews.json'),{version:1,overviews:[]})});
if(assetRegistry && fs.existsSync(path.join(root,'data/sources/ancient-wisdom-atlas.json'))) {
  mergeSacredTexts(result.books,compileSacredTexts(read(path.join(root,'data/sources/ancient-wisdom-atlas.json')),assetRegistry));
  result.categories=indexLibraryCategories(result.books);
}
const audioCsvPath = path.join(root,'content/library-audio.csv');
if (fs.existsSync(audioCsvPath)) {
  let audioCsvText = fs.readFileSync(audioCsvPath,'utf8');
  const pendingAudioCsvPath = path.join(root,'content/library-audio-pending.csv');
  if (fs.existsSync(pendingAudioCsvPath)) {
    const pending = mergePendingLibraryAudio({books:result.books, csvText:audioCsvText, pendingCsvText:fs.readFileSync(pendingAudioCsvPath,'utf8')});
    audioCsvText = pending.csvText;
    console.log("Pending audio companions: " + pending.applied.length + " attached, " + pending.waiting.length + " waiting for their Library record.");
  }
  result.books = attachLibraryAudio({books:result.books, csvText:audioCsvText});
}
applyLibraryRightsDefaults(result.books);
if (assetRegistry) applyLibraryMcpAccess(result.books, assetRegistry.assets);
const ttsManifestPath = path.join(root, 'content/library-tts.json');
if (fs.existsSync(ttsManifestPath)) {
  const ttsItems = read(ttsManifestPath, { items: {} }).items || {};
  for (const book of result.books) {
    const ttsUrl = ttsItems[book.id]?.url;
    if (typeof ttsUrl === 'string' && ttsUrl.startsWith('https://assets.acuity.institute/library/tts/')) {
      book.ttsUrl = ttsUrl;
    }
  }
}
// Intake links (e.g. Dropbox shared links with access keys) stay in the authenticated R2
// provenance release; they must never reach the browser bundle, static pages or public JSON.
for (const book of result.books) if (book.sourceUrl && !isPublicSourceUrl(book.sourceUrl)) book.sourceUrl = '';
for (const record of result.manifest) for (const key of Object.keys(record)) if (typeof record[key] === 'string' && /^https?:\/\//.test(record[key]) && !isPublicSourceUrl(record[key])) record[key] = '';
const redirects = read(redirectsPath,{});
if (assetRegistry) for (const asset of assetRegistry.assets) redirects[asset.legacyUrl] = asset.url;
for (const old of previous) {
  const current = result.books.find(book=>book.id === old.id);
  if (!current) continue;
  for (const format of ['pdf','epub','text','pptx']) if (old[format] && current[format] && old[format] !== current[format]) redirects[old[format]] = current[format];
}
// Collapse moves so saved source/download links keep working across repeated reorganisations.
for (const source of Object.keys(redirects)) {
  let target=redirects[source];const seen=new Set([source]);
  while (redirects[target] && !seen.has(target)) {seen.add(target);target=redirects[target];}
  if (seen.has(target) || source===target) delete redirects[source]; else redirects[source]=target;
}
function toClientBook(book) {
  const projected = {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    translator: book.translator,
    collection: book.collection,
    period: book.period,
    language: book.language,
    description: book.description,
    ...(book.shortDescription ? { shortDescription: book.shortDescription } : {}),
    editionNote: book.editionNote,
    tags: book.tags,
    sourceUrl: book.sourceUrl,
    ...(book.sourceId != null ? { sourceId: book.sourceId } : {}),
    rights: book.rights,
    ...(book.markdown ? { markdown: book.markdown } : {}),
    ...(book.trademark ? { trademark: book.trademark } : {}),
    ...(book.pdf ? { pdf: book.pdf } : {}),
    ...(book.epub ? { epub: book.epub } : {}),
    ...(book.text ? { text: book.text } : {}),
    ...(book.pptx ? { pptx: book.pptx } : {}),
    accent: book.accent,
    ...(book.pages != null ? { pages: book.pages } : {}),
    ...(book.pdfBytes != null ? { pdfBytes: book.pdfBytes } : {}),
    categoryKey: book.categoryKey,
    categoryPath: book.categoryPath,
    categoryLabel: book.categoryLabel,
    kind: book.kind,
    ...(book.primaryFormat ? { primaryFormat: book.primaryFormat } : {}),
    capabilities: book.capabilities,
    assets: (book.assets || []).map(({ format, sha256 }) => ({ format, sha256 })),
    ...(book.direction ? { direction: book.direction } : {}),
    ...(book.overviews?.length
      ? {
          overviews: book.overviews.map(({ id, title, sourceBookIds, language, pages, imageOnly, pdf, pptx, pdfBytes }) => ({
            id,
            title,
            sourceBookIds,
            language,
            pages,
            imageOnly,
            ...(pdf ? { pdf } : {}),
            ...(pptx ? { pptx } : {}),
            ...(pdfBytes != null ? { pdfBytes } : {}),
          })),
        }
      : {}),
    ...(book.audio ? { audio: book.audio } : {}),
    ...(book.ttsUrl ? { ttsUrl: book.ttsUrl } : {}),
  };
  return projected;
}
const clientCatalogue = path.join(root, 'src/data/libraryCatalogueClient.json');
for (const [file,data] of [[catalogue,result.books],[path.join(root,'src/data/libraryCategories.json'),result.categories],[manifestPath,result.manifest],[redirectsPath,redirects]]) fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
fs.writeFileSync(clientCatalogue, JSON.stringify(result.books.map(toClientBook)));
console.log(`Indexed ${result.books.length} curated records across ${result.categories.length} categories. Ebook launchers: ${result.books.filter(b=>b.capabilities.ebook).length}. Audio/video companions: ${result.books.filter(b=>b.audio).length}.`);
await buildReaderGuide(root);


const clientReleasePath = path.join(root, 'src/data/libraryRelease.json');
if (assetRegistry) {
  const registry = read(registryPath,{});
  const releaseData = {version:1,release:registry.release,sourceCommit:registry.sourceCommit,assetCount:assetRegistry.assets.length,catalogueUrl:`https://assets.acuity.institute/library/catalogues/public-${registry.release}.json`};
  fs.writeFileSync(path.join(root,'public/library/release.json'),JSON.stringify(releaseData,null,2)+'\n');
  fs.writeFileSync(clientReleasePath, JSON.stringify({ catalogueUrl: releaseData.catalogueUrl }) + '\n');
} else if (!fs.existsSync(clientReleasePath)) {
  fs.writeFileSync(clientReleasePath, JSON.stringify({ catalogueUrl: '' }) + '\n');
}

const timelineResearch = [
  ...read(path.join(root, 'src/data/libraryTimelineAtlas.json'), []),
  ...read(path.join(root, 'src/data/libraryTimelineEditions.json'), []),
];
const researchById = new Map(timelineResearch.map(item => [item.id, item]));
const manifestCsvPath = path.join(root, 'content/library-manifest.csv');
const existingManifestCsv = fs.existsSync(manifestCsvPath) ? fs.readFileSync(manifestCsvPath, 'utf8') : '';
const releaseName = read(path.join(root, 'public/library/release.json'), {}).release || '';
fs.writeFileSync(manifestCsvPath, buildLibraryManifestCsv({
  books: result.books,
  researchById,
  existingCsvText: existingManifestCsv,
  release: releaseName,
}));
