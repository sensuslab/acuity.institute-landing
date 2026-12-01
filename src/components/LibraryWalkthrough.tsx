import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Compass,
  Headphones,
  PlayCircle,
  Presentation,
  Route,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { books, filterBooks, isExplainerVideo, type LibraryBook } from '../data/library';
import { ebookPageTones, type EbookPageTone } from './ebookAppearance';
import './libraryWalkthrough.css';

const steps = [
  {
    label: 'Browse',
    title: 'Find a text',
    description: 'Search by title, author or subject. Filter by category or format — including E-Book, PDF, Audiobook, and Audio & explainer — and switch between grid and list views.',
    tip: 'Open any entry for edition notes, downloads, visual overviews, and audio recordings.',
  },
  {
    label: 'Read',
    title: 'Make the page your own',
    description: 'Read E-Book opens an adjustable edition. Open PDF shows the original page layout.',
    tip: 'In the e-book reader, use Contents to jump to a chapter, the arrows to turn a page and Settings to change the font, size or page colour.',
  },
  {
    label: 'Save',
    title: 'Return to your reading',
    description: 'Bookmark any entry to find it again in your Reading list.',
    tip: 'To reopen an e-book at the same passage, turn on “Remember my place on this device” in the reader’s Settings. Bookmarks and reading positions stay in this browser.',
  },
  {
    label: 'Companions',
    title: 'Audio & visual overviews',
    description: 'Look for the Visual overview available badge to inspect companion PDF slide decks, or click Audio version available on cards to listen in an embedded YouTube player.',
    tip: 'Full audiobooks are preferred whenever available (including chaptered playlists). Where no audiobook exists, an Explainer video available badge links a curated commentary video.',
  },
  {
    label: 'Explore',
    title: 'Timeline, Atlas & Journey',
    description: 'Move beyond the catalogue grid into chronological views covering every Library record — each carrying the same audio, explainer, and edition cards.',
    tip: 'Use the Library Timeline for a reference index aligned with the main Library, or step into the illustrated Atlas of Ages and Journey through time.',
  },
] as const;

type WalkthroughProps = {
  onClose: () => void;
  onPractice: () => void;
  onTryAudio?: (book: LibraryBook) => void;
};

export default function LibraryWalkthrough({ onClose, onPractice, onTryAudio }: WalkthroughProps) {
  const [step, setStep] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pointerStartedOutside = useRef(false);
  const current = steps[step];
  const isLastStep = step === steps.length - 1;

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [step]);

  return (
    <dialog
      ref={dialog}
      id="library-guide"
      className="library-walkthrough"
      aria-labelledby="walkthrough-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { pointerStartedOutside.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (event.target === event.currentTarget && pointerStartedOutside.current) onClose();
      }}
    >
      <div className="walkthrough-layout">
        <header className="walkthrough-header">
          <div><BookOpen size={19} aria-hidden="true" /><h2 id="walkthrough-title">How to use the Library</h2></div>
          <button className="walkthrough-icon" type="button" aria-label="Close walkthrough" onClick={onClose}><X size={20} /></button>
        </header>

        <nav className="walkthrough-steps" aria-label="Walkthrough steps">
          <ol>
            {steps.map(({ label }, index) => (
              <li key={label}>
                <button type="button" aria-current={index === step ? 'step' : undefined} onClick={() => setStep(index)}>
                  <span aria-hidden="true">{index + 1}</span>{label}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="walkthrough-body" ref={content}>
          <section className="walkthrough-copy" aria-labelledby="walkthrough-step-title">
            <h3 id="walkthrough-step-title" ref={title} tabIndex={-1}>{current.title}</h3>
            <p>{current.description}</p>
            <p>{current.tip}</p>
            {step === 1 && <button type="button" className="walkthrough-practice" onClick={onPractice}>Open the practice e-book <ArrowRight size={17} aria-hidden="true" /></button>}
          </section>

          <div className="walkthrough-stage">
            {step === 0 && <BrowsePreview />}
            {step === 1 && <ReaderPreview />}
            {step === 2 && <BookmarkPreview />}
            {step === 3 && <CompanionsPreview onTryAudio={onTryAudio} />}
            {step === 4 && <TimeViewsPreview onNavigate={onClose} />}
          </div>
        </div>

        <footer className="walkthrough-footer">
          {step > 0 ? <button className="walkthrough-back" type="button" onClick={() => setStep(step - 1)}><ChevronLeft size={18} aria-hidden="true" /> Back</button>
            : <button className="walkthrough-back" type="button" onClick={onClose}>Skip walkthrough</button>}
          <button className="walkthrough-next" type="button" onClick={() => isLastStep ? onClose() : setStep(step + 1)}>
            {isLastStep ? 'Explore the Library' : 'Next'} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </dialog>
  );
}

const sampleIds = new Set([
  'gitanjali-tagore-1913',
  'hymn-of-jesus-mead-1907',
  'practical-mysticism-evelyn-underhill',
]);
const browseSample = books.filter(book => sampleIds.has(book.id));

function BrowsePreview() {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState('all');
  const results = filterBooks(query, 'All collections', format, 'all', browseSample);
  return (
    <div className="walkthrough-preview">
      <div className="walkthrough-preview-heading"><Search size={17} aria-hidden="true" /> Try a sample search</div>
      <div className="walkthrough-search">
        <input type="search" aria-label="Search sample texts" placeholder="Try Tagore" value={query} onChange={event => setQuery(event.target.value)} />
        <select aria-label="Sample format" value={format} onChange={event => setFormat(event.target.value)}>
          <option value="all">All formats</option>
          <option value="ebook">E-Book reader</option>
          <option value="pdf">PDF</option>
          <option value="audiobook">Audiobook</option>
          <option value="audio">Audio &amp; explainer</option>
        </select>
      </div>
      <ul className="walkthrough-results" aria-label="Sample results">
        {results.map(book => (
          <li key={book.id}>
            <span>{book.title}<small>{book.translator || book.author}</small></span>
            <span>{[book.pdf && 'PDF', book.epub && 'EPUB', book.audio && (isExplainerVideo(book.audio) ? 'Explainer' : 'Audio')].filter(Boolean).join(' / ')}</span>
          </li>
        ))}
      </ul>
      <p className="walkthrough-status" role="status">{results.length === 0 ? 'No sample texts match.' : `${results.length} sample ${results.length === 1 ? 'match' : 'matches'}`}</p>
    </div>
  );
}

const practicePages = [
  { title: 'Turn a page', text: 'Use the arrows to move forward and back. On a keyboard, try the Left and Right Arrow keys in the full reader.' },
  { title: 'Read comfortably', text: 'Open Settings to try a warmer page or a larger text size. You can also change the font in the full reader.' },
] as const;

function ReaderPreview() {
  const [page, setPage] = useState(0);
  const [tone, setTone] = useState<EbookPageTone>('soft');
  const [largeText, setLargeText] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const currentPage = practicePages[page];
  return (
    <div className="walkthrough-preview walkthrough-reader-preview">
      <div className="walkthrough-reader-toolbar">
        <span><BookOpen size={17} aria-hidden="true" /> Reader preview</span>
        <button className="walkthrough-icon" type="button" aria-label="Preview settings" aria-expanded={showSettings} aria-controls="walkthrough-preview-settings" onClick={() => setShowSettings(!showSettings)}>
          <Settings size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="walkthrough-reader-settings" id="walkthrough-preview-settings" hidden={!showSettings}>
        <label>Page colour
          <select aria-label="Preview page colour" value={tone} onChange={event => setTone(event.target.value as EbookPageTone)}>
            {Object.entries(ebookPageTones).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
          </select>
        </label>
        <button type="button" aria-pressed={largeText} onClick={() => setLargeText(!largeText)}>Larger text</button>
      </div>
      <div className={`walkthrough-paper${largeText ? ' walkthrough-paper-large' : ''}`} style={{ backgroundColor: ebookPageTones[tone].background }} aria-live="polite">
        <h4>{currentPage.title}</h4>
        <p>{currentPage.text}</p>
      </div>
      <div className="walkthrough-pagination">
        <button className="walkthrough-icon" type="button" aria-label="Previous sample page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
        <span>Page {page + 1} of {practicePages.length}</span>
        <button className="walkthrough-icon" type="button" aria-label="Next sample page" disabled={page === practicePages.length - 1} onClick={() => setPage(page + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

function BookmarkPreview() {
  const [saved, setSaved] = useState(false);
  return (
    <div className="walkthrough-preview walkthrough-bookmark-preview">
      <div className="walkthrough-preview-heading"><Bookmark size={17} aria-hidden="true" /> Try a sample bookmark</div>
      <div className="walkthrough-bookmark-card">
        <div><strong>Gitanjali (Song Offerings)</strong><small>Rabindranath Tagore</small></div>
        <button className="walkthrough-icon" type="button" aria-label="Bookmark sample text" aria-pressed={saved} onClick={() => setSaved(!saved)}>
          <Bookmark fill={saved ? 'currentColor' : 'none'} size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="walkthrough-reading-list">
        <h4>Sample reading list</h4>
        <p role="status">{saved ? 'Gitanjali (Song Offerings) is saved.' : 'No sample bookmarks yet.'}</p>
      </div>
    </div>
  );
}

const companionSample = books.find(book => book.id === 'tao-te-ching-legge' && !!book.audio && !!book.overviews?.length)
  || books.find(book => !!book.audio && !!book.overviews?.length);

function CompanionsPreview({ onTryAudio }: { onTryAudio?: (book: LibraryBook) => void }) {
  const [tab, setTab] = useState<'audio' | 'overview'>('audio');
  const overview = companionSample?.overviews?.[0];
  const audio = companionSample?.audio;

  return (
    <div className="walkthrough-preview walkthrough-companions-preview">
      <div className="walkthrough-preview-heading"><Headphones size={17} aria-hidden="true" /> Card badges &amp; playback</div>
      <div className="walkthrough-companion-card">
        <span className="walkthrough-companion-eyebrow">{companionSample?.categoryLabel || 'Sacred Texts'}</span>
        <strong>{companionSample?.title || 'Tao Te Ching'}</strong>
        <small>{companionSample?.translator ? `Translated by ${companionSample.translator}` : companionSample?.author || 'Laozi'}</small>
        <div className="walkthrough-companion-badges">
          <button
            type="button"
            className="walkthrough-badge walkthrough-badge-audio"
            aria-pressed={tab === 'audio'}
            onClick={() => setTab('audio')}
          >
            <Headphones size={13} aria-hidden="true" /> Audio version available
          </button>
          <button
            type="button"
            className="walkthrough-badge walkthrough-badge-overview"
            aria-pressed={tab === 'overview'}
            onClick={() => setTab('overview')}
          >
            <Presentation size={13} aria-hidden="true" /> Visual overview available
          </button>
        </div>
      </div>

      {tab === 'audio' ? (
        <div className="walkthrough-companion-detail">
          <div className="walkthrough-mini-player">
            <PlayCircle size={20} aria-hidden="true" />
            <div>
              <strong>{audio?.title || 'Tao Te Ching — Full Audiobook'}</strong>
              <span>{[audio?.channel || 'YouTube', audio?.duration || '1:42:47'].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          <p>Clicking <em>Audio version available</em> on any card opens an embedded YouTube player with chapter navigation for playlists. Where no audiobook exists, an <em>Explainer video available</em> badge provides a curated overview video.</p>
          {companionSample && onTryAudio && (
            <button type="button" className="walkthrough-practice" onClick={() => onTryAudio(companionSample)}>
              Try the embedded player with {companionSample.title} <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="walkthrough-companion-detail">
          <div className="walkthrough-mini-player walkthrough-mini-overview">
            <Presentation size={20} aria-hidden="true" />
            <div>
              <strong>{overview?.title || 'Tao Te Ching — visual overview'}</strong>
              <span>{overview ? `${overview.language} · ${overview.pages} slides · PDF / PPTX` : 'Companion PDF slide deck'}</span>
            </div>
          </div>
          <p>Select <em>Visual overview available</em> on a card or in edition details to read or present accompanying PDF slide decks that map key themes before diving into the full text.</p>
        </div>
      )}
    </div>
  );
}

const timeViews = [
  {
    id: 'atlas',
    label: 'Atlas of Ages',
    icon: Compass,
    eyebrow: 'Interactive sky-plot',
    heading: 'Atlas of Ages',
    summary: 'Explore an illustrated sky-plot of dated texts across nine historical eras, paired with an archival bookshelf, live search, undated archive, and audio playback.',
    to: '/library/timeline/?layout=atlas&view=content',
    cta: 'Explore Atlas of Ages',
    image: '/library/timeline-art/walkthrough-atlas.webp',
    imageAlt: 'Screenshot of Atlas of Ages showing the Classical antiquity illustrated panorama, constellation timeline markers, and dark-emerald archival header.',
    accent: 'experiential',
  },
  {
    id: 'journey',
    label: 'Journey through time',
    icon: Route,
    eyebrow: 'Immersive chronology',
    heading: 'Journey through time',
    summary: 'Scroll through painted historical scenes from antiquity to today, switch into the horizontal Cover timeline, search all works, and launch audiobooks directly.',
    to: '/library/timeline/?layout=journey&view=content',
    cta: 'Begin Journey through time',
    image: '/library/timeline-art/walkthrough-journey.webp',
    imageAlt: 'Screenshot of Journey through time showing the Before 500 BCE painted river vista, reading drawer with cover thumbnails, and audio badges.',
    accent: 'experiential',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    icon: CalendarRange,
    eyebrow: 'Chronological reference',
    heading: 'Library timeline',
    summary: 'Follow all 760 records by Publication or Content date alongside the main Open Library palette, era distribution bars, collection pills, and audio triggers.',
    to: '/library/timeline/',
    cta: 'Open Library timeline',
    image: '/library/timeline-art/walkthrough-timeline.webp',
    imageAlt: 'Screenshot of Library timeline showing the obsidian-and-gold orbital header, chronology distribution bar chart, and collection filters.',
    accent: 'reference',
  },
] as const;

function TimeViewsPreview({ onNavigate }: { onNavigate: () => void }) {
  const [selected, setSelected] = useState<'atlas' | 'journey' | 'timeline'>('atlas');
  const active = timeViews.find(view => view.id === selected) ?? timeViews[0];
  const Icon = active.icon;

  return (
    <div className="walkthrough-preview walkthrough-time-preview">
      <div className="walkthrough-preview-heading"><Compass size={17} aria-hidden="true" /> Preview chronological views</div>

      <div className="walkthrough-time-stage">
        <Link
          className={`walkthrough-time-shot walkthrough-time-shot-${active.accent}`}
          to={active.to}
          onClick={onNavigate}
        >
          <img
            src={active.image}
            alt={active.imageAlt}
            width={960}
            height={600}
            decoding="async"
          />
          <span className="walkthrough-time-shot-overlay">
            <span className="walkthrough-time-eyebrow"><Icon size={13} aria-hidden="true" /> {active.eyebrow}</span>
            <span className="walkthrough-time-open">Open view <ArrowUpRight size={14} aria-hidden="true" /></span>
          </span>
        </Link>

        <div className="walkthrough-time-thumbs" role="tablist" aria-label="Chronological views">
          {timeViews.map(view => {
            const TabIcon = view.icon;
            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={selected === view.id}
                onClick={() => setSelected(view.id)}
              >
                <span className="walkthrough-time-thumb-frame">
                  <img
                    src={view.image}
                    alt=""
                    aria-hidden="true"
                    width={320}
                    height={200}
                    decoding="async"
                  />
                </span>
                <span className="walkthrough-time-thumb-label">
                  <TabIcon size={12} aria-hidden="true" />
                  <span>{view.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="walkthrough-time-card" role="tabpanel">
        <div className="walkthrough-time-card-head">
          <h4>{active.heading}</h4>
          <Link className="walkthrough-time-link" to={active.to} onClick={onNavigate}>
            {active.cta} <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <p>{active.summary}</p>
      </div>
    </div>
  );
}
