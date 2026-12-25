import catalogue from './libraryCatalogueClient.json';
import categoryIndex from './libraryCategories.json';
import readerGuideData from './readerGuide.json';
import {
  audioActionLabel,
  audioBadgeLabel,
  audioCompactLabel,
  isAudiobook,
  isExplainerVideo,
  mergeBundledAudio,
  mergeCatalogueWithBundled,
  youtubeEmbedUrl,
  youtubeWatchUrl,
  type LibraryAudio,
  type LibraryAudioChapter,
  type LibraryAudioMediaType,
} from './libraryAudio';

export {
  audioActionLabel,
  audioBadgeLabel,
  audioCompactLabel,
  isAudiobook,
  isExplainerVideo,
  mergeBundledAudio,
  mergeCatalogueWithBundled,
  youtubeEmbedUrl,
  youtubeWatchUrl,
  type LibraryAudio,
  type LibraryAudioChapter,
  type LibraryAudioMediaType,
};
export type LibraryOverview = {
  id:string; title:string; sourceBookIds:string[]; language:string; pages:number;
  imageOnly:boolean; pdf?:string; pptx?:string; pdfBytes?:number;
  assets?:{format:string;url?:string;bytes?:number;sha256:string}[];
};
export type LibraryBook = {
  id: string; title: string; subtitle: string; author: string; translator: string | null;
  collection: string; period: string; language: string; description: string;
  shortDescription?: string;
  editionNote: string; tags: string[]; sourceUrl: string; sourceId?: number; rights: string;
  markdown?: string; rightsMetadata?:Record<string,unknown>; trademark?:{status:string;marks:string[];use_rules:string}; sourceMetadata?:Record<string,unknown>; pdf?: string; epub?: string; text?: string; pptx?: string; accent: string; pages?: number; pdfBytes?: number;
  categoryKey: string; categoryPath: string[]; categoryLabel: string; kind: string;
  primaryFormat?: string;
  capabilities: {pdf:boolean; ebook:boolean; present:boolean};
  assets: {format:string;url?:string;bytes?:number;sha256:string}[];
  direction?: 'ltr' | 'rtl';
  overviews?: LibraryOverview[];
  audio?: LibraryAudio;
  ttsUrl?: string;
};
export type LibraryCategory = {key:string;label:string;path:string[];depth:number;count:number};
export const books: LibraryBook[] = (catalogue as LibraryBook[]).map(book => ({
  ...book,
  direction: book.direction === 'rtl' ? 'rtl' : 'ltr',
}));
export const categories: LibraryCategory[] = categoryIndex;
export const readerGuide: LibraryBook = {
  id: readerGuideData.id,
  title: readerGuideData.title,
  description: readerGuideData.description,
  author: 'Acuity Institute',
  subtitle: '',
  translator: null,
  collection: '',
  period: '',
  language: 'English',
  editionNote: 'A practice edition for the Acuity Library reader.',
  rights: '',
  tags: [],
  sourceUrl: '',
  epub: `/library/${readerGuideData.id}.epub?edition=${readerGuideData.version}`,
  markdown: `/library/${readerGuideData.id}.md`,
  accent: 'sage',
  categoryKey: '',
  categoryPath: [],
  categoryLabel: 'Reader guide',
  kind: 'guide',
  capabilities: { pdf: false, ebook: true, present: false },
  assets: [],
};
export const collections = [...new Set(books.map(book => book.collection))];
// Companion EPUBs require their paired source. An EPUB can also be the primary edition.
export const canReadEbook = (book: Pick<LibraryBook, 'pdf' | 'epub' | 'markdown' | 'primaryFormat'>) =>
  !!(book.epub && (book.pdf || book.markdown || book.primaryFormat === 'epub'));
export function inCategory(book: Pick<LibraryBook,'categoryKey'>, category: string) {
  return category === 'all' || (category === '_uncategorised' ? !book.categoryKey : book.categoryKey === category || book.categoryKey.startsWith(category + '/'));
}

const searchTextCache = new WeakMap<LibraryBook, string>();
function searchableText(book: LibraryBook): string {
  let cached = searchTextCache.get(book);
  if (cached === undefined) {
    cached = [book.title, book.subtitle, book.author, book.translator, book.collection, book.categoryLabel, book.description, ...book.tags].join(' ').toLocaleLowerCase();
    searchTextCache.set(book, cached);
  }
  return cached;
}

export function filterBooks(query: string, collection: string, format: string, category = 'all', catalogue:LibraryBook[] = books) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return catalogue.filter(book => {
    const hasFormat = format === 'all' || (
      format === 'ebook' ? canReadEbook(book)
        : format === 'pdf' ? !!book.pdf
          : format === 'pptx' ? !!book.pptx
            : format === 'audio' ? !!book.audio
              : format === 'audiobook' ? isAudiobook(book.audio)
                : !!book.epub
    );
    if (!hasFormat || (collection !== 'All collections' && book.collection !== collection) || !inCategory(book, category)) {
      return false;
    }
    if (!terms.length) return true;
    const searchable = searchableText(book);
    return terms.every(term => searchable.includes(term));
  });
}
