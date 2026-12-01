import atlas from './libraryTimelineAtlas.json';
import editions from './libraryTimelineEditions.json';
import records from './libraryTimelineRecords.json';
import type { LibraryBook } from './library';

export type TimelineMode = 'publication' | 'content';

export interface DatedPeriod {
  start: number;
  end: number;
  label: string;
  basis: string;
}

export interface PublicationResearch {
  id: string;
  publication?: DatedPeriod;
  content?: DatedPeriod;
  edition: string;
  firstPublication: string;
  origin: string;
  subject: string;
  status: string;
  sources: string[];
  notes?: string;
}

export interface TimelineEntry {
  book: LibraryBook;
  collection: string;
  research?: PublicationResearch;
  date?: DatedPeriod;
  era: string;
}

export const eras = [
  { id: 'early-antiquity', label: 'Before 500 BCE', axis: 'Before 500 BCE', compact: ['<500', 'BCE'], through: -501 },
  { id: 'antiquity', label: '500 BCE to 499 CE', axis: '500 BCE–499', compact: ['500', 'BCE–', '499'], through: 499 },
  { id: '500-1499', label: '500–1499', axis: '500–1499', compact: ['500–', '1499'], through: 1499 },
  { id: '1500-1799', label: '1500–1799', axis: '1500–1799', compact: ['1500–', '1799'], through: 1799 },
  { id: '1800-1849', label: '1800–1849', axis: '1800–1849', compact: ['1800–', '1849'], through: 1849 },
  { id: '1850-1899', label: '1850–1899', axis: '1850–1899', compact: ['1850–', '1899'], through: 1899 },
  { id: '1900-1949', label: '1900–1949', axis: '1900–1949', compact: ['1900–', '1949'], through: 1949 },
  { id: '1950-1999', label: '1950–1999', axis: '1950–1999', compact: ['1950–', '1999'], through: 1999 },
  { id: '2000-present', label: '2000–present', axis: 'Since 2000', compact: ['2000', 'on'], through: Infinity },
] as const;

const titleOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const researchById = new Map<string, PublicationResearch>([...atlas, ...editions].map(row => [row.id, row]));

// Editions written in this repo can reach the timeline before the public catalogue includes them.
export function includeCodebaseRecords(books: LibraryBook[]): LibraryBook[] {
  const seen = new Set(books.map(book => book.id));
  const extra = (records as LibraryBook[]).filter(book => !seen.has(book.id));
  return extra.length ? [...books, ...extra] : books;
}
const eraFor = (date?: DatedPeriod) => date ? eras.find(era => date.start <= era.through)?.id ?? 'undated' : 'undated';

export function buildTimeline(books: LibraryBook[], mode: TimelineMode): TimelineEntry[] {
  return books.map(book => {
    const research = researchById.get(book.id);
    const date = research?.[mode];
    return {
      book,
      collection: book.categoryPath[0] || book.collection,
      research,
      date,
      era: eraFor(date),
    };
  }).sort((a, b) =>
    (a.date?.start ?? Infinity) - (b.date?.start ?? Infinity) ||
    titleOrder.compare(a.book.title, b.book.title) ||
    titleOrder.compare(a.book.id, b.book.id)
  );
}

export function matchesTimelineQuery(entry: TimelineEntry, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const { book, research, collection, date } = entry;
  const searchable = [
    book.title, book.subtitle, book.author, book.translator, book.categoryLabel, collection,
    ...book.tags, date?.label, research?.edition, research?.firstPublication,
    research?.origin, research?.subject,
  ].join(' ').toLocaleLowerCase();
  return needle.split(/\s+/).every(word => searchable.includes(word));
}

const features = {
  publication: [
    'atlas-buddhist-diamond-sutra-gemmell-gutenberg', 'geneva-bible', 'harmonices-mundi-latin-1619',
    'the-kybalion', 'the-human-before-the-world', 'the-book-of-knowledge-the-keys-of-enoch',
  ],
  content: [
    'tao-te-ching-legge', 'meditations', 'waite-real-history-rosicrucians-1887',
    'the-stone-watchers-a-history-of-rapa-nui-and-the-moai', 'adam-kadmon-and-the-anthropos',
    'the-human-before-the-world',
  ],
};

export function featuredTimelineEntries(entries: TimelineEntry[], mode: TimelineMode, spread: boolean) {
  const eligible = entries.filter(entry => entry.date);
  const curated = features[mode].flatMap(id => eligible.find(entry => entry.book.id === id) ?? []);
  const first = curated[0] ?? eligible[0];
  if (!first) return [];

  const pool = [...new Set([...curated, ...eligible])];
  const selected = [first];
  if (spread) {
    for (const entry of pool) {
      if (!selected.some(item => item.era === entry.era)) selected.push(entry);
      if (selected.length === 3) break;
    }
  }
  for (const entry of pool) {
    if (selected.length === 3) break;
    if (!selected.includes(entry)) selected.push(entry);
  }
  return selected.sort((a, b) => a.date!.start - b.date!.start);
}
