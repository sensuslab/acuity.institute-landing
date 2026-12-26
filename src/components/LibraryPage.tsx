import { lazy, memo, startTransition, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Bookmark, BookOpen, CalendarRange, Compass, ExternalLink, Headphones, HelpCircle, Hexagon, LayoutGrid, List, MessageSquare, PlayCircle, Route, Search, Smartphone, Volume2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  audioActionLabel,
  audioBadgeLabel,
  books as bundledBooks,
  categories as bundledCategories,
  canReadEbook,
  filterBooks,
  isExplainerVideo,
  mergeCatalogueWithBundled,
  readerGuide,
  type LibraryBook,
  type LibraryOverview,
} from '../data/library';
import './library.css';
import { fetchPublicLibraryUpdate } from '../data/publicLibrary';
import {
  isStandalonePwa,
  markInstallPromptDismissed,
  registerLibraryServiceWorker,
  requestPersistentStorage,
  shouldShowInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../lib/libraryPwa';
import AudioPlayerModal from './AudioPlayerModal';
import BookActions, { type ReaderMode } from './BookActions';
import { BookmarkButton, LibraryFormatActions, ShareArticleButton } from './LibraryEntryActions';
import LibraryInstallPrompt from './LibraryInstallPrompt';
import LibraryOverviews from './LibraryOverviews';
import LibraryWalkthrough from './LibraryWalkthrough';
import { useOptionalLibrarian } from './librarian/LibrarianContext';
import { useReadingList } from './useReadingList';
const PdfReader = lazy(() => import('./PdfReader'));
const EbookReader = lazy(() => import('./EbookReader'));

const libraryWalkthroughAnchor = '#library-guide';
const seenKey = 'acuity.library.walkthrough.v2';
const INITIAL_BATCH = 24;
const BATCH_STEP = 24;
let shownThisSession = false;

function shouldOpenLibraryWalkthrough() {
  if (window.location.hash === libraryWalkthroughAnchor) return true;
  const params = new URLSearchParams(window.location.search);
  if (['book', 'q', 'format', 'overview', 'audio', 'install', 'librarian', 'ask'].some(key => params.has(key))) return false;
  if (shownThisSession) return false;
  try {
    return window.localStorage.getItem(seenKey) !== 'seen';
  } catch {
    return true;
  }
}

function recordSummary(book: LibraryBook) {
  return {
    id: book.id,
    title: book.title,
    author: book.author || undefined,
    translator: book.translator || undefined,
    period: book.period || undefined,
    collection: book.collection || undefined,
    shortDescription: book.shortDescription || book.description.slice(0, 220),
    ttsUrl: book.ttsUrl,
    hasAudio: Boolean(book.audio),
  };
}

function selectedIdFromUrl() {
  return new URLSearchParams(window.location.search).get('book');
}
function audioIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('audio') === '1' ? params.get('book') : null;
}
function readingFromUrl(): { mode: ReaderMode; overviewId: string } | undefined {
  const params = new URLSearchParams(window.location.search);
  const overviewId = params.get('overview');
  return overviewId ? { mode: params.get('view') === 'present' ? 'present' : 'pdf', overviewId } : undefined;
}
const titleOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const compareTitles = (a: LibraryBook, b: LibraryBook) => titleOrder.compare(a.title, b.title);
const compareCategories = (a: LibraryBook, b: LibraryBook) =>
  titleOrder.compare(a.categoryPath.join(' / ') || a.categoryLabel, b.categoryPath.join(' / ') || b.categoryLabel) || compareTitles(a, b);

function clearOverviewUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete('overview'); url.searchParams.delete('view');
  window.history.replaceState({}, '', url);
}

type CardProps = {
  book: LibraryBook;
  index: number;
  saved: boolean;
  onChoose: (book: LibraryBook, mode?: ReaderMode) => void;
  onAudio: (book: LibraryBook) => void;
  onToggleBookmark: (id: string) => void;
};

const LibraryGridCard = memo(function LibraryGridCard({ book, index, saved, onChoose, onAudio, onToggleBookmark }: CardProps) {
  const formatsLabel = [
    book.pdf && 'PDF',
    book.epub && 'EPUB',
    book.pptx && 'PPTX',
    book.markdown && 'Markdown',
    book.audio && (isExplainerVideo(book.audio) ? 'Explainer' : 'Audio'),
  ].filter(Boolean).join(' / ');

  return (
    <li className="library-card">
      <button className={`library-cover cover-${book.accent}`} onClick={() => onChoose(book)} aria-label={`View ${book.title}`}>
        <span className="cover-top">{book.kind === 'presentation' ? 'ACUITY PRESENTATIONS' : 'ACUITY READING EDITIONS'} <span>{String(index + 1).padStart(2, '0')}</span></span>
        <span className="cover-symbol" aria-hidden="true"><span />✧</span>
        <span className="cover-title">{book.title}</span><span className="cover-author">{book.author}</span><span className="cover-bottom">{book.period}<ArrowUpRight size={16} /></span>
      </button>
      <div className="library-card-body">
        <div className="library-card-label">
          <span className="library-eyebrow">{book.categoryLabel}</span>
          <div className="library-entry-actions">
            <ShareArticleButton book={book} />
            <BookmarkButton book={book} saved={saved} onToggle={() => onToggleBookmark(book.id)} />
          </div>
        </div>
        <h3><button onClick={() => onChoose(book)}>{book.title}</button></h3>
        <p className="library-byline">{book.translator ? `Translated by ${book.translator}` : book.author}</p>
        <p>{book.shortDescription || book.description}</p>
        {(!!book.overviews?.length || !!book.audio) && (
          <div className="library-card-badges">
            {!!book.overviews?.length && <button type="button" className="library-overview-badge" onClick={() => onChoose(book)}>Visual overview available</button>}
            {book.audio && (
              <button
                type="button"
                className={isExplainerVideo(book.audio) ? 'library-audio-badge library-audio-badge-explainer' : 'library-audio-badge'}
                onClick={() => onAudio(book)}
                aria-label={`${audioActionLabel(book.audio)} for ${book.title}`}
              >
                {isExplainerVideo(book.audio) ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />} {audioBadgeLabel(book.audio)}
              </button>
            )}
          </div>
        )}
        <div className="library-card-meta">
          <span>{book.language}{book.pages ? ` · ${book.pages} ${book.kind === 'presentation' ? 'slides' : 'pages'}` : ''}</span>
          <span>{formatsLabel}</span>
        </div>
        <button className="library-read-link" onClick={() => onChoose(book, book.pdf ? 'pdf' : undefined)}>{book.pdf ? 'Open PDF' : 'View edition'}<ArrowUpRight size={17} /></button>
        {canReadEbook(book) && <button className="library-read-link ebook-launch" onClick={() => onChoose(book, 'ebook')}>Read E-Book <BookOpen size={17} /></button>}
      </div>
    </li>
  );
});

const LibraryListRow = memo(function LibraryListRow({ book, saved, onChoose, onAudio, onToggleBookmark }: Omit<CardProps, 'index'>) {
  return (
    <li className="library-list-row">
      <div className="library-list-entry">
        <span className="library-eyebrow">{book.categoryLabel}</span>
        <h3><button onClick={() => onChoose(book)}>{book.title}</button></h3>
        <p className="library-byline">{book.translator ? `Translated by ${book.translator}` : book.author}</p>
      </div>
      <div className="library-entry-actions">
        <LibraryFormatActions book={book} onOpen={mode => onChoose(book, mode)} onOverview={() => onChoose(book)} onAudio={() => onAudio(book)} />
        <ShareArticleButton book={book} />
        <BookmarkButton book={book} saved={saved} onToggle={() => onToggleBookmark(book.id)} />
      </div>
    </li>
  );
});

export default function LibraryPage() {
  const feedbackHref = window.location.hostname === 'library.acuity.institute'
    ? 'https://acuity.institute/feedback/?area=library'
    : '/feedback/?area=library';
  const [{ books, categories }, setCatalogue] = useState({ books: bundledBooks, categories: bundledCategories });

  useEffect(() => {
    void registerLibraryServiceWorker();
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timerId: number | undefined;
    let idleId: number | undefined;
    const runUpdate = () => {
      void fetchPublicLibraryUpdate(controller.signal)
        .then(remote => {
          if (!remote) return;
          startTransition(() => {
            setCatalogue(mergeCatalogueWithBundled(remote.books, bundledBooks));
          });
        })
        .catch(() => {/* The verified build-time catalogue remains available offline. */});
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(runUpdate, { timeout: 2500 });
    } else {
      timerId = window.setTimeout(runUpdate, 1200);
    }
    return () => {
      controller.abort();
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const deferredQuery = useDeferredValue(query);
  const [format, setFormat] = useState(() => {
    const selected = new URLSearchParams(window.location.search).get('format');
    return selected && ['pdf', 'epub', 'pptx', 'ebook', 'audio', 'audiobook'].includes(selected) ? selected : 'all';
  });
  const [sort, setSort] = useState('curated');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [scope, setScope] = useState<'all' | 'saved'>('all');
  const [category, setCategory] = useState('all');
  const { savedIds, toggleBookmark, canSave } = useReadingList();
  const readingListTab = useRef<HTMLButtonElement>(null);
  // The static edition pages link to the Librarian with a book, not a second open dialog.
  const [launchRecord] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return ['open', 'voice'].includes(params.get('librarian') || '') ? params.get('book') : null;
  });
  const [selectedId, setSelectedId] = useState(() => launchRecord ? null : selectedIdFromUrl());
  const [audioBookId, setAudioBookId] = useState<string | null>(audioIdFromUrl);
  const [reading, setReading] = useState<{ mode: ReaderMode; overviewId?: string; practice?: boolean } | undefined>(readingFromUrl);
  const selected = reading?.practice || selectedId === readerGuide.id ? readerGuide : books.find(book => book.id === selectedId);
  const audioBook = audioBookId ? books.find(book => book.id === audioBookId && !!book.audio) : undefined;

  const [installPromptOpen, setInstallPromptOpen] = useState(shouldShowInstallPrompt);
  const [nativePrompt, setNativePrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone] = useState(isStandalonePwa);

  const dismissInstallPrompt = useCallback(() => {
    markInstallPromptDismissed();
    setInstallPromptOpen(false);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setNativePrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setNativePrompt(null);
      dismissInstallPrompt();
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [dismissInstallPrompt]);

  const handleNativeInstall = useCallback(async () => {
    if (!nativePrompt) return;
    try {
      await nativePrompt.prompt();
      const choice = await nativePrompt.userChoice;
      if (choice.outcome === 'accepted') dismissInstallPrompt();
    } catch {
      // Fall back to keeping manual instructions visible.
    }
  }, [nativePrompt, dismissInstallPrompt]);

  const [walkthroughOpen, setWalkthroughOpen] = useState(() => !shouldShowInstallPrompt() && shouldOpenLibraryWalkthrough());
  useEffect(() => {
    if (!walkthroughOpen) return;
    shownThisSession = true;
    try {
      window.localStorage.setItem(seenKey, 'seen');
    } catch {
      // The walkthrough still stays dismissed for this session if storage is unavailable.
    }
  }, [walkthroughOpen]);
  const helpLink = useRef<HTMLAnchorElement>(null);
  const closeWalkthrough = () => {
    if (window.location.hash === libraryWalkthroughAnchor) {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState(window.history.state, '', url);
    }
    setWalkthroughOpen(false);
    requestAnimationFrame(() => helpLink.current?.focus({ preventScroll: true }));
  };
  const closeReader = useCallback(() => { clearOverviewUrl(); setReading(undefined); }, []);
  const readPdf = useCallback(() => setReading({ mode: 'pdf' }), []);
  const openOverview = (overview: LibraryOverview, present: boolean) => {
    const url = new URL(window.location.href);
    url.searchParams.set('overview', overview.id); url.searchParams.set('view', present ? 'present' : 'pdf');
    window.history.pushState({}, '', url);
    setReading({ mode: present ? 'present' : 'pdf', overviewId: overview.id });
  };
  const readSource = () => { clearOverviewUrl(); setReading({ mode: selected && canReadEbook(selected) ? 'ebook' : 'pdf' }); };
  const activeOverview = selected?.overviews?.find(item => item.id === reading?.overviewId);
  const readerOpen = reading && (!reading.overviewId || activeOverview);
  const pdfDocument = activeOverview ? {
    title: activeOverview.title, pdf: activeOverview.pdf, author: 'Acuity Institute · Visual overview', sourceUrl: '',
  } : selected;

  useEffect(() => {
    const onPop = () => {
      setSelectedId(selectedIdFromUrl());
      setAudioBookId(audioIdFromUrl());
      setReading(readingFromUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openAudio = useCallback((book: LibraryBook) => {
    if (!book.audio) return;
    setAudioBookId(book.id);
    const url = new URL(window.location.href);
    url.searchParams.set('book', book.id);
    url.searchParams.set('audio', '1');
    url.searchParams.delete('overview');
    url.searchParams.delete('view');
    window.history.pushState({}, '', url);
  }, []);

  const closeAudio = useCallback(() => {
    setAudioBookId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('audio');
    if (!selectedId) url.searchParams.delete('book');
    window.history.replaceState({}, '', url);
  }, [selectedId]);

  const choose = useCallback((book: LibraryBook, mode?: ReaderMode) => {
    setSelectedId(book.id);
    setAudioBookId(null);
    setReading(mode ? { mode } : undefined);
    const url = new URL(window.location.href);
    url.searchParams.set('book', book.id);
    url.searchParams.delete('overview');
    url.searchParams.delete('view');
    url.searchParams.delete('audio');
    window.history.pushState({}, '', url);
  }, []);

  const librarian = useOptionalLibrarian();
  const openWidget = librarian?.openWidget;
  useEffect(() => {
    if (!launchRecord || !openWidget) return;
    const record = books.find(book => book.id === launchRecord);
    if (!record) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('librarian')) return;
    openWidget({ record: recordSummary(record) });
    url.searchParams.delete('librarian');
    url.searchParams.delete('book');
    window.history.replaceState({}, '', url);
  }, [launchRecord, openWidget, books]);
  const setLibrarianContext = librarian?.setContext;
  const setLibrarianSuppressed = librarian?.setSuppressed;
  const registerRecordHandler = librarian?.registerRecordHandler;

  useEffect(() => {
    if (!setLibrarianContext) return;
    setLibrarianContext({
      route: 'library-browse',
      url: window.location.href,
      view: scope === 'saved' ? 'saved' : layout,
      collection: category === 'all' ? undefined : categories.find(c => c.key === category)?.label || category,
      format: format === 'all' ? undefined : format,
      searchQuery: deferredQuery.trim() || undefined,
      record: selected ? recordSummary(selected) : undefined,
    });
  }, [setLibrarianContext, scope, layout, category, categories, format, deferredQuery, selected]);

  useEffect(() => {
    if (!setLibrarianSuppressed) return;
    setLibrarianSuppressed(Boolean(installPromptOpen || walkthroughOpen || readerOpen || audioBook));
    return () => setLibrarianSuppressed(false);
  }, [setLibrarianSuppressed, installPromptOpen, walkthroughOpen, readerOpen, audioBook]);

  useEffect(() => {
    if (!registerRecordHandler) return;
    registerRecordHandler(id => {
      const target = books.find(b => b.id === id);
      if (target) choose(target);
    });
    return () => registerRecordHandler(undefined);
  }, [registerRecordHandler, books, choose]);

  const closeDetails = () => {
    setSelectedId(null);
    setReading(undefined);
    const url = new URL(window.location.href);
    url.searchParams.delete('book');
    url.searchParams.delete('overview');
    url.searchParams.delete('view');
    url.searchParams.delete('audio');
    window.history.pushState({}, '', url);
  };

  const catalogue = useMemo(
    () => (scope === 'saved' ? books.filter(book => savedIds.has(book.id)) : books),
    [books, savedIds, scope],
  );

  const filtered = useMemo(() => {
    const result = filterBooks(deferredQuery, 'All collections', format, category, catalogue);
    if (sort === 'title') return [...result].sort(compareTitles);
    if (sort === 'category') return [...result].sort(compareCategories);
    return result;
  }, [deferredQuery, format, category, catalogue, sort]);

  const initialBatch = typeof IntersectionObserver !== 'undefined' ? INITIAL_BATCH : Number.MAX_SAFE_INTEGER;
  const filterKey = `${deferredQuery}\0${format}\0${category}\0${sort}\0${scope}\0${layout}`;
  const [batchState, setBatchState] = useState({ key: filterKey, count: initialBatch });
  const visibleCount = batchState.key === filterKey ? batchState.count : initialBatch;
  const visibleBooks = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const hasMore = visibleCount < filtered.length;
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const showMore = useCallback(() => {
    startTransition(() => {
      setBatchState(prev => ({
        key: filterKey,
        count: (prev.key === filterKey ? prev.count : initialBatch) + BATCH_STEP,
      }));
    });
  }, [filterKey, initialBatch]);

  useEffect(() => {
    if (!hasMore) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) showMore();
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, showMore]);

  const reset = () => { setQuery(''); setFormat('all'); setCategory('all'); };

  const handleCardBookmark = useCallback((id: string) => {
    if (scope === 'saved') readingListTab.current?.focus();
    toggleBookmark(id);
  }, [scope, toggleBookmark]);

  const bookmark = (book: LibraryBook, showLabel = false) => book.id === readerGuide.id ? null : <BookmarkButton
    book={book}
    saved={savedIds.has(book.id)}
    showLabel={showLabel}
    onToggle={() => {
      if (!showLabel && scope === 'saved') readingListTab.current?.focus();
      toggleBookmark(book.id);
    }}
  />;

  return <div className="library-shell">
    <a className="library-skip" href="#catalogue">Skip to catalogue</a>
    <header className="library-nav">
      <a className="library-brand" href="https://acuity.institute/"><Hexagon size={22} strokeWidth={1.2} /><span>ACUITY <small>INSTITUTE</small></span></a>
      <nav aria-label="Library navigation"><a href="https://acuity.institute/#manifesto">Our philosophy</a><a href="https://acuity.institute/#contact">Get in touch</a><a className="library-home" href="https://acuity.institute/"><ArrowLeft size={15} /> Back to Acuity</a></nav>
    </header>
    <main id="main" tabIndex={-1}>
      <section className="library-intro">
        <div className="library-orbit" aria-hidden="true"><span>✧</span></div>
        <div className="library-eyebrow">THE ARCHIVE <span /> OPEN READING COLLECTION</div>
        <h1>A library for<br /><em>the enquiring mind.</em></h1>
        <p>Ancient wisdom. Enduring questions. Explore texts across philosophy and esoteric traditions, with room to form your own understanding.</p>
        <div className="library-intro-meta"><span><BookOpen size={15} /> {books.length} texts & presentations</span><span>Free to read & download</span><span>No account needed</span><Link className="library-help-link" to="/library/timeline/"><CalendarRange size={16} aria-hidden="true" /> Browse the timeline</Link><Link className="library-help-link" to="/library/timeline/?layout=atlas&amp;view=content"><Compass size={16} aria-hidden="true" /> Atlas of Ages</Link><Link className="library-help-link" to="/library/timeline/?layout=journey&amp;view=content"><Route size={16} aria-hidden="true" /> Journey through time</Link><Link className="library-help-link" to="/library/mcp/"><MessageSquare size={16} aria-hidden="true" /> Connect your AI chat</Link><a ref={helpLink} className="library-help-link" href={libraryWalkthroughAnchor} aria-haspopup="dialog" onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setWalkthroughOpen(true);
        }}><HelpCircle size={16} aria-hidden="true" /> How to use the Library</a>{!standalone && <button type="button" className="library-install-trigger" onClick={() => setInstallPromptOpen(true)}><Smartphone size={15} aria-hidden="true" /> Install app</button>}</div>
      </section>
      <section id="catalogue" className="library-catalogue" aria-label="Browse the library">
        <div className="library-toolbar">
          <label className="library-search"><Search size={19} /><span className="sr-only">Search titles, authors or subjects</span><input type="search" placeholder="Find a text, author or idea…" value={query} onChange={event => setQuery(event.target.value)} />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={18} /></button>}</label>
          <label className="library-select"><span>Format</span><select aria-label="Format" value={format} onChange={event => setFormat(event.target.value)}><option value="all">All formats</option><option value="pdf">PDF</option><option value="epub">EPUB</option><option value="ebook">E-Book reader</option><option value="audiobook">Audiobook</option><option value="audio">Audio &amp; explainer</option><option value="pptx">PowerPoint</option></select></label>
          <label className="library-select"><span>Order</span><select aria-label="Order" value={sort} onChange={event => setSort(event.target.value)}><option value="curated">Curated order</option><option value="title">Title A–Z</option><option value="category">Category</option></select></label>
        </div>
        <div className="library-category-row"><div className="library-collections" aria-label="Filter by category"><button aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All categories</button>{categories.filter(item => item.depth === 0).map(item => <button key={item.key} aria-pressed={category === item.key || category.startsWith(item.key + '/')} onClick={() => setCategory(item.key)}>{item.label} <span>{item.count}</span></button>)}</div><label className="library-select category-select"><span>Category</span><select aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map(item => <option key={item.key} value={item.key}>{'— '.repeat(item.depth)}{item.label} ({item.count})</option>)}</select></label></div>
        <div className="library-view-bar">
          <div className="library-view-switch" role="group" aria-label="Catalogue scope">
            <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All entries</button>
            <button ref={readingListTab} aria-pressed={scope === 'saved'} onClick={() => setScope('saved')}><Bookmark size={15} aria-hidden="true" /> Reading list</button>
          </div>
          <div className="library-view-switch" role="group" aria-label="Catalogue view">
            <button aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><LayoutGrid size={15} aria-hidden="true" /> Grid view</button>
            <button aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={16} aria-hidden="true" /> List view</button>
          </div>
        </div>
        <div className="library-results"><h2>{scope === 'saved' ? 'Your reading list' : category === 'all' ? 'The collection' : categories.find(item => item.key === category)?.path.join(' / ')}</h2><span role="status">{filtered.length} {filtered.length === 1 ? 'match' : 'matches'}</span></div>
        {scope === 'saved' && <p className="library-saved-note">{canSave ? 'Bookmarks are stored on this device.' : 'Browser storage is unavailable. Bookmarks last for this visit.'}</p>}
        <ol className={layout === 'grid' ? 'library-grid' : 'library-list'} role="list">
          {visibleBooks.map((book, index) => layout === 'list' ? (
            <LibraryListRow
              key={book.id}
              book={book}
              saved={savedIds.has(book.id)}
              onChoose={choose}
              onAudio={openAudio}
              onToggleBookmark={handleCardBookmark}
            />
          ) : (
            <LibraryGridCard
              key={book.id}
              book={book}
              index={index}
              saved={savedIds.has(book.id)}
              onChoose={choose}
              onAudio={openAudio}
              onToggleBookmark={handleCardBookmark}
            />
          ))}
        </ol>
        {hasMore && (
          <div ref={loadMoreRef} className="library-load-more">
            <p>Showing {visibleBooks.length} of {filtered.length} entries</p>
            <button type="button" className="library-secondary" onClick={showMore}>
              Show more titles ({filtered.length - visibleBooks.length} remaining)
            </button>
          </div>
        )}
        {!filtered.length && (scope === 'saved' && !catalogue.length
          ? <div className="library-empty"><Bookmark size={32} /><h3>Your reading list is empty.</h3><p>Use the bookmark button on any Library entry to save it here.</p><button className="library-primary" onClick={() => setScope('all')}>Browse all entries</button></div>
          : <div className="library-empty"><BookOpen size={32} /><h3>No items found.</h3><p>Try another title, author or subject, or clear the filters.</p><button className="library-primary" onClick={reset}>Clear filters</button></div>)}
      </section>
      <section className="library-next"><span className="library-eyebrow">A FOUNDATION FOR DEEPER INQUIRY</span><h2>Begin with the source.</h2><p>This is the first chapter of the Acuity Library. Our next step is a workspace for asking questions across texts, comparing passages and tracing answers back to their sources.</p><span className="library-planned">AI-assisted inquiry · In development</span><a href={feedbackHref}>Suggest a text or share an idea <ArrowUpRight size={16} /></a></section>
    </main>
    <footer className="library-footer"><span>© 2026 Acuity Institute</span><p>Historical texts invite interpretation, not unquestioning acceptance.</p><div className="flex flex-wrap justify-center gap-x-4 gap-y-2">{librarian?.dismissed && <button type="button" className="librarian-footer-restore" onClick={librarian.restorePill}>Librarian</button>}<a href="https://acuity.institute/about/">About Acuity</a><a href={feedbackHref}>Feedback on Acuity</a><a href="https://acuity.institute/privacy/">Privacy</a></div></footer>
    {!installPromptOpen && walkthroughOpen && <LibraryWalkthrough onClose={closeWalkthrough} onPractice={() => {
      closeWalkthrough();
      setReading({ mode: 'ebook', practice: true });
    }} onTryAudio={book => {
      closeWalkthrough();
      openAudio(book);
    }} />}
    {!installPromptOpen && !walkthroughOpen && selected && !readerOpen && !audioBook && <BookDetails book={selected} bookmark={bookmark(selected, true)} onClose={closeDetails} onRead={mode => setReading({ mode })} onOverview={openOverview} onAudio={() => openAudio(selected)} onAskLibrarian={librarian ? () => {
      closeDetails();
      librarian.openWidget({ mode: 'chat', record: recordSummary(selected) });
    } : undefined} />}
    {!installPromptOpen && !walkthroughOpen && selected && reading && readerOpen && <Suspense fallback={<div className="library-loading" role="status">Opening the reading room… <button onClick={closeReader}>Cancel</button></div>}>{reading.mode === 'ebook' && canReadEbook(selected) ? <EbookReader key={selected.id} book={selected} onClose={closeReader} onReadPdf={readPdf} /> : pdfDocument && <PdfReader key={activeOverview?.id || selected.id} book={pdfDocument} onClose={closeReader} initialPresentation={reading.mode === 'present'} documentLabel={activeOverview ? 'Visual overview · Companion slides' : undefined} onReadSource={activeOverview ? readSource : undefined} />}</Suspense>}
    {!installPromptOpen && !walkthroughOpen && <AudioPlayerModal book={audioBook} onClose={closeAudio} onOpenBook={b => { closeAudio(); choose(b); }} openBookLabel="Edition details" />}
    <LibraryInstallPrompt
      open={installPromptOpen}
      onDismiss={dismissInstallPrompt}
      nativePrompt={nativePrompt}
      onNativeInstall={handleNativeInstall}
    />
  </div>;
}

function BookDetails({ book, bookmark, onClose, onRead, onOverview, onAudio, onAskLibrarian }: { book: LibraryBook; bookmark: React.ReactNode; onClose: () => void; onRead: (mode: ReaderMode) => void; onOverview: (overview: LibraryOverview, present: boolean) => void; onAudio: () => void; onAskLibrarian?: () => void }) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const ttsRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { dialog?.showModal(); return () => { dialog?.close(); ttsRef.current?.pause(); }; }, [dialog]);
  const toggleSynopsisTts = () => {
    if (!book.ttsUrl) return;
    if (!ttsRef.current) {
      ttsRef.current = new Audio(book.ttsUrl);
      ttsRef.current.addEventListener('ended', () => setTtsPlaying(false));
    }
    if (ttsPlaying) {
      ttsRef.current.pause();
      setTtsPlaying(false);
    } else {
      void ttsRef.current.play().then(() => setTtsPlaying(true)).catch(() => setTtsPlaying(false));
    }
  };
  const audio = book.audio;
  const explainer = isExplainerVideo(audio);
  return <dialog ref={setDialog} className="library-details" onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="book-title">
    <button className="library-close" onClick={onClose} aria-label="Close book details" autoFocus><X /></button>
    <div className="library-eyebrow">{book.categoryLabel}{book.period && ` / ${book.period}`}</div><h2 id="book-title">{book.title}</h2><p className="library-byline">{book.author}{book.translator && ` · Translation by ${book.translator}`}</p><p>{book.description}</p>
    <div className="library-detail-actions">{bookmark}<ShareArticleButton book={book} showLabel />{book.ttsUrl && <button type="button" className="librarian-ask-btn" onClick={toggleSynopsisTts}><Volume2 size={15} aria-hidden="true" /> {ttsPlaying ? 'Pause synopsis' : 'Listen to synopsis'}</button>}{onAskLibrarian && <button type="button" className="librarian-ask-btn" aria-haspopup="dialog" onClick={onAskLibrarian}><MessageSquare size={15} aria-hidden="true" /> Ask me about this record</button>}</div>
    <BookActions book={book} onRead={onRead} onAudio={onAudio} />
    {audio && <section className="library-audio-section" aria-labelledby="audio-heading">
      <h3 id="audio-heading">{explainer ? <PlayCircle size={18} aria-hidden="true" /> : <Headphones size={18} aria-hidden="true" />} {explainer ? 'Explainer video' : 'Audio version'}</h3>
      <p>{explainer ? 'No full audiobook recording is currently available; watch this commentary and overview video on YouTube.' : 'Listen to the curated YouTube audiobook recording directly inside the Library.'}</p>
      <article className="library-audio-card">
        <div className={explainer ? 'audio-cover audio-cover-explainer' : 'audio-cover'} aria-hidden="true">{explainer ? <PlayCircle size={28} /> : <Headphones size={28} />}<span>{explainer ? 'EXPLAINER' : audio.playlistCount ? `${audio.playlistCount} PARTS` : 'AUDIOBOOK'}</span></div>
        <div className="overview-content"><h4>{audio.title}</h4>
          <p>{[audio.channel, audio.duration].filter(Boolean).join(' · ')}</p>
          <div className="library-downloads">
            <button type="button" className="library-primary" onClick={onAudio}>{explainer ? <PlayCircle size={16} aria-hidden="true" /> : <Headphones size={16} aria-hidden="true" />} {explainer ? 'Play explainer video' : 'Play audiobook'}</button>
            <a className="library-secondary" href={audio.youtubeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Open on YouTube</a>
          </div>
        </div>
      </article>
    </section>}
    <LibraryOverviews overviews={book.overviews || []} onOpen={onOverview} />
    <div className="library-edition"><h3>About this edition</h3><p>{book.editionNote}</p><p>{book.rights}</p>{book.sourceUrl && <a href={book.sourceUrl} target="_blank" rel="noreferrer">{book.sourceId ? 'View source at Project Gutenberg' : 'View edition source'} <ArrowUpRight size={14} /></a>}{book.markdown && <a href={book.markdown} download>Download Markdown source <ArrowUpRight size={14} /></a>}{book.trademark && <><h3>Trademark metadata</h3><p>{book.trademark.marks.join(', ') || book.trademark.status}. {book.trademark.use_rules}</p></>}{book.text && <a href={book.text} target="_blank" rel="noreferrer">Read accessible plain text <ArrowUpRight size={14} /></a>}{bundledBooks.some(item => item.id === book.id) && <a href={`/library/${book.id}/`}>Permanent page for this {book.kind === 'presentation' ? 'presentation' : 'text'} <ArrowUpRight size={14} /></a>}</div>
  </dialog>;
}
