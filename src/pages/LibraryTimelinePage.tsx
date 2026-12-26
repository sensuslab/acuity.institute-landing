import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CalendarDays, ChevronDown, Clock, Compass, Headphones, Hexagon, List, MessageSquare, PlayCircle, Route, Search, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { audioActionLabel, audioBadgeLabel, books as bundledBooks, isExplainerVideo, mergeBundledAudio, mergeCatalogueWithBundled } from '../data/library';
import { fetchPublicLibraryUpdate } from '../data/publicLibrary';
import { buildTimeline, eras, featuredTimelineEntries, includeCodebaseRecords, matchesTimelineQuery, type TimelineEntry, type TimelineMode } from '../data/libraryTimeline';
import AudioPlayerModal from '../components/AudioPlayerModal';
import { useOptionalLibrarian } from '../components/librarian/LibrarianContext';
import './libraryTimeline.css';
import LibraryAges from './LibraryAges';
import LibraryJourney from './LibraryJourney';
import LibraryCoverTimeline from './LibraryCoverTimeline';

const pageSize = 24;
const number = new Intl.NumberFormat('en');
const modes = {
  publication: {
    title: 'Publication',
    icon: BookOpen,
    description: 'Follow first publications, early printed witnesses and the editions preserved by the Library.',
    detail: 'Where an original publication date is uncertain, the timeline uses a dated witness or edition when available.',
  },
  content: {
    title: 'Content',
    icon: Clock,
    description: 'Explore when texts were composed and when the events, traditions and ideas they discuss originated.',
    detail: 'For historical commentary and retellings, the timeline follows the subject period. Dates of fieldwork are labelled when a tradition’s origin is uncertain.',
  },
} satisfies Record<TimelineMode, { title: string; icon: typeof Clock; description: string; detail: string }>;

function dateDisplay(entry: TimelineEntry) {
  return entry.date?.label || 'Undated';
}

function Chronology({
  entries, activeEra, onSelect,
}: {
  entries: TimelineEntry[];
  activeEra: string;
  onSelect: (era: string) => void;
}) {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.era, (counts.get(entry.era) ?? 0) + 1);
  const peak = Math.max(1, ...eras.map(era => counts.get(era.id) ?? 0));
  const dated = entries.length - (counts.get('undated') || 0);
  const undatedCount = counts.get('undated') || 0;
  return <section className="timeline-chart" aria-labelledby="timeline-chart-title">
    <div className="timeline-chart-heading">
      <h2 id="timeline-chart-title">Chronology</h2>
      <span>{number.format(dated)} dated{undatedCount > 0 ? ` · ${number.format(undatedCount)} undated` : ''}</span>
    </div>
    <div className="timeline-chart-scroll">
      <div className="timeline-bars" role="group" aria-label="Filter by period">
        {eras.map(era => {
          const count = counts.get(era.id) ?? 0;
          return <button key={era.id} type="button" className="timeline-bar" aria-pressed={activeEra === era.id}
            aria-label={`${era.label}, ${count} ${count === 1 ? 'record' : 'records'}`}
            onClick={() => onSelect(activeEra === era.id ? 'all' : era.id)}>
            <span className="timeline-bar-track" aria-hidden="true">
              <span className="timeline-bar-count">{number.format(count)}</span>
              <span className="timeline-bar-fill" style={{ height: count ? `max(4px, ${count / peak * 84}%)` : 0 }} />
            </span>
            <span className="timeline-bar-label" aria-hidden="true">
              <span className="timeline-axis-wide">{era.axis}</span>
              <span className="timeline-axis-compact">{era.compact.map(part => <span key={part}>{part}</span>)}</span>
            </span>
          </button>;
        })}
      </div>
    </div>
  </section>;
}

function Feature({ entry, onOpen, onPlayAudio }: { entry: TimelineEntry; onOpen: (id: string) => void; onPlayAudio: (id: string) => void }) {
  const audio = entry.book.audio;
  const explainer = isExplainerVideo(audio);
  return <article className="timeline-feature">
    <button className="timeline-feature-trigger" type="button" onClick={() => onOpen(entry.book.id)}>
      <span className="timeline-feature-top"><span>{entry.collection}</span><BookOpen size={17} strokeWidth={1.4} aria-hidden="true" /></span>
      <span className="timeline-feature-date">{dateDisplay(entry)}</span>
      <span className="timeline-feature-title" dir="auto">{entry.book.title}</span>
      {entry.book.author && entry.book.author !== 'Unknown' && <span className="timeline-feature-author">{entry.book.author}</span>}
    </button>
    {audio && <button
      type="button"
      className={explainer ? 'timeline-audio-badge timeline-audio-badge-explainer' : 'timeline-audio-badge'}
      aria-label={`${audioActionLabel(audio)} for ${entry.book.title}`}
      onClick={() => onPlayAudio(entry.book.id)}
    >
      {explainer ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />}
      <span>{audioBadgeLabel(audio)}</span>
    </button>}
  </article>;
}

function EntryRow({ entry, onOpen, onPlayAudio }: { entry: TimelineEntry; onOpen: (id: string) => void; onPlayAudio: (id: string) => void }) {
  const { book, collection, date, research } = entry;
  const audio = book.audio;
  const explainer = isExplainerVideo(audio);
  return <li className="timeline-entry">
    <div className="timeline-entry-date">
      <span>{dateDisplay(entry)}</span>
      {date && <span className="timeline-entry-basis">{date.basis}</span>}
    </div>
    <div className="timeline-entry-text">
      <h4><button type="button" onClick={() => onOpen(book.id)} dir="auto">{book.title}</button></h4>
      <p>{[book.author && book.author !== 'Unknown' ? book.author : '', collection].filter(Boolean).join(' · ')}</p>
      {research?.status === 'File mismatch' && <p className="timeline-entry-flag">Catalogue discrepancy</p>}
      {audio && <button
        type="button"
        className={explainer ? 'timeline-audio-badge timeline-audio-badge-explainer' : 'timeline-audio-badge'}
        aria-label={`${audioActionLabel(audio)} for ${book.title}`}
        onClick={() => onPlayAudio(book.id)}
      >
        {explainer ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />}
        <span>{audioBadgeLabel(audio)}</span>
      </button>}
    </div>
    <Link className="timeline-read-link" to={`/library/?book=${encodeURIComponent(book.id)}`} aria-label={`Open ${book.title} in the Library`}>Open record</Link>
  </li>;
}

function ResearchDialog({ entry, onClose, onPlayAudio, showDescription, onAskLibrarian }: { entry: TimelineEntry | undefined; onClose: () => void; onPlayAudio: (id: string) => void; showDescription: boolean; onAskLibrarian?: (entry: TimelineEntry) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (entry && node && !node.open) node.showModal();
    if (!entry && node?.open) node.close();
  }, [entry]);

  const research = entry?.research;
  const audio = entry?.book.audio;
  const explainer = isExplainerVideo(audio);
  const facts = research ? [
    ['Edition represented', research.edition],
    ['First publication or witness', research.firstPublication],
    ['Composition or textual origin', research.origin],
    ['Historical subject period', research.subject],
  ].filter(([, value]) => value && value !== '—') : [];
  const sources = (research?.sources ?? []).filter(url => url.startsWith('https://'));
  return <dialog ref={dialog} className="timeline-dialog" aria-labelledby="timeline-record-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    {entry && <div className="timeline-dialog-inner">
      <button type="button" className="timeline-close" aria-label="Close record details" autoFocus onClick={() => dialog.current?.close()}><X size={21} /></button>
      <p className="timeline-label">{entry.collection}</p>
      <h2 id="timeline-record-title" dir="auto">{entry.book.title}</h2>
      {entry.book.author && entry.book.author !== 'Unknown' && <p className="timeline-dialog-author">Catalogue credit · {entry.book.author}</p>}
      {showDescription && entry.book.description && <p className="ages-record-description">{entry.book.description}</p>}
      {facts.length > 0 && <dl className="timeline-facts">{facts.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {research ? <p className="timeline-dialog-status">{research.status}{research.notes && ` · ${research.notes}`}</p> :
        <p className="timeline-dialog-status">{entry.book.kind === 'presentation' ? 'Research presentation. Outside the written-work dating audit.' : 'No dating research is available for this record.'}</p>}
      {audio && <div className="timeline-dialog-audio">
        <span className={explainer ? 'timeline-audio-tag timeline-audio-tag-explainer' : 'timeline-audio-tag'}>
          {explainer ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />}
          {audioBadgeLabel(audio)}
        </span>
        <p>{audio.title}{audio.channel ? ` · ${audio.channel}` : ''}{audio.duration ? ` · ${audio.duration}` : ''}</p>
      </div>}
      {sources.length > 0 && <div className="timeline-sources">
        <h3>Dating sources</h3>
        <ol>{sources.map((url, index) => <li key={url}><a href={url} target="_blank" rel="noreferrer">
          {index + 1}. {new URL(url).hostname.replace(/^www\./, '')}
        </a></li>)}</ol>
      </div>}
      <div className="timeline-dialog-actions">
        <Link className="timeline-primary" to={`/library/?book=${encodeURIComponent(entry.book.id)}`}><BookOpen size={17} aria-hidden="true" /> Open in the Library</Link>
        {onAskLibrarian && <button
          type="button"
          className="librarian-ask-btn"
          aria-haspopup="dialog"
          onClick={() => {
            dialog.current?.close();
            onAskLibrarian(entry);
          }}
        >
          <MessageSquare size={15} aria-hidden="true" /> Ask me about this record
        </button>}
        {audio && <button
          type="button"
          className="timeline-audio-action"
          onClick={() => {
            dialog.current?.close();
            onPlayAudio(entry.book.id);
          }}
        >
          {explainer ? <PlayCircle size={17} aria-hidden="true" /> : <Headphones size={17} aria-hidden="true" />}
          <span>{audioBadgeLabel(audio)}{audio.duration ? ` · ${audio.duration}` : ''}</span>
        </button>}
      </div>
    </div>}
  </dialog>;
}

export default function LibraryTimelinePage() {
  const [books, setBooks] = useState(() => includeCodebaseRecords(bundledBooks));
  useEffect(() => {
    const controller = new AbortController();
    void fetchPublicLibraryUpdate(controller.signal)
      .then(catalogue => {
        if (!catalogue) return;
        setBooks(mergeBundledAudio(includeCodebaseRecords(mergeCatalogueWithBundled(catalogue.books, bundledBooks).books), bundledBooks));
      })
      .catch(() => {
      // Use the same embedded catalogue as the Library if the live release is unavailable.
    });
    return () => controller.abort();
  }, []);

  const [params, setParams] = useSearchParams();
  const view: TimelineMode = params.get('view') === 'content' ? 'content' : 'publication';
  const collection = params.get('collection') || 'all';
  const requestedEra = params.get('period');
  const activeEra = requestedEra === 'undated' || eras.some(era => era.id === requestedEra) ? requestedEra! : 'all';
  const query = params.get('q') ?? '';
  const [page, setPage] = useState({ key: '', limit: pageSize });
  const [openedId, setOpenedId] = useState<string>();
  const [audioBookId, setAudioBookId] = useState<string>();
  const entries = useMemo(() => buildTimeline(books, view), [books, view]);
  const collectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) counts.set(entry.collection, (counts.get(entry.collection) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [entries]);
  const scoped = useMemo(() => entries.filter(entry =>
    (collection === 'all' || entry.collection === collection) && matchesTimelineQuery(entry, query)
  ), [collection, entries, query]);
  const records = activeEra === 'all' ? scoped : scoped.filter(entry => entry.era === activeEra);
  const featured = query.trim() || activeEra === 'undated' ? [] : featuredTimelineEntries(records, view, activeEra === 'all');
  const selectionKey = [view, collection, activeEra, query].join('\n');
  const limit = page.key === selectionKey ? page.limit : pageSize;
  const opened = entries.find(entry => entry.book.id === openedId);
  const audioBook = entries.find(entry => entry.book.id === audioBookId && !!entry.book.audio)?.book;
  const playAudio = (id: string) => {
    setOpenedId(undefined);
    setAudioBookId(id);
  };
  const groupOrder = [...eras.map(era => [era.id, era.label] as const), ['undated', 'Undated'] as const];
  const groups = new Map<string, TimelineEntry[]>();
  for (const entry of records.slice(0, limit)) {
    const group = groups.get(entry.era) ?? [];
    group.push(entry);
    groups.set(entry.era, group);
  }

  const update = (changes: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace });
  };
  const selectEra = (era: string) => update({ period: era === 'all' ? '' : era });
  const selectMode = (mode: TimelineMode) => update({ view: mode === 'publication' ? '' : 'content', period: '' });
  const selectCollection = (value: string) => update({ collection: value === 'all' ? '' : value });
  const activeLabel = groupOrder.find(([id]) => id === activeEra)?.[1] ?? 'All dates';
  const undated = scoped.filter(entry => entry.era === 'undated').length;

  const layout = params.get('layout');
  const atlas = layout === 'atlas';
  const journey = layout === 'journey';
  const covers = layout === 'covers';
  const librarian = useOptionalLibrarian();
  const setLibrarianContext = librarian?.setContext;
  const setLibrarianSuppressed = librarian?.setSuppressed;
  const registerRecordHandler = librarian?.registerRecordHandler;

  useEffect(() => {
    if (!setLibrarianContext) return;
    setLibrarianContext({
      route: 'library-timeline',
      url: window.location.href,
      view: atlas ? 'atlas' : journey ? 'journey' : covers ? 'covers' : 'classic',
      timelineMode: view,
      period: activeEra === 'all' ? undefined : activeLabel,
      collection: collection === 'all' ? undefined : collection,
      searchQuery: query.trim() || undefined,
      record: opened
        ? {
            id: opened.book.id,
            title: opened.book.title,
            author: opened.book.author || undefined,
            translator: opened.book.translator || undefined,
            period: opened.book.period || undefined,
            collection: opened.collection || undefined,
            shortDescription: opened.book.shortDescription || opened.book.description?.slice(0, 220),
            ttsUrl: opened.book.ttsUrl,
            hasAudio: Boolean(opened.book.audio),
          }
        : undefined,
    });
  }, [setLibrarianContext, atlas, journey, covers, view, activeEra, activeLabel, collection, query, opened]);

  useEffect(() => {
    if (!setLibrarianSuppressed) return;
    setLibrarianSuppressed(Boolean(audioBook));
    return () => setLibrarianSuppressed(false);
  }, [setLibrarianSuppressed, audioBook]);

  useEffect(() => {
    if (!registerRecordHandler) return;
    registerRecordHandler(id => setOpenedId(id));
    return () => registerRecordHandler(undefined);
  }, [registerRecordHandler]);

  const askAboutEntry = librarian
    ? (entry: TimelineEntry) => {
        setOpenedId(undefined);
        librarian.openWidget({
          mode: 'chat',
          record: {
            id: entry.book.id,
            title: entry.book.title,
            author: entry.book.author || undefined,
            translator: entry.book.translator || undefined,
            period: entry.book.period || undefined,
            collection: entry.collection || undefined,
            shortDescription: entry.book.shortDescription || entry.book.description?.slice(0, 220),
            ttsUrl: entry.book.ttsUrl,
            hasAudio: Boolean(entry.book.audio),
          },
        });
      }
    : undefined;
  const layoutLink = (value: string) => {
    const next = new URLSearchParams(params);
    next.delete('undated');
    if (value !== 'journey' && value !== 'covers') next.delete('scope');
    if (journey && value === 'covers' && activeEra === 'all' && next.get('scope') !== 'all') {
      next.set('period', eras[0].id);
    }
    if (value) next.set('layout', value);
    else next.delete('layout');
    return '/library/timeline/' + (next.size ? '?' + next.toString() : '');
  };
  const classicUrl = layoutLink('');
  const atlasUrl = layoutLink('atlas');
  const journeyUrl = layoutLink('journey');
  const coversUrl = layoutLink('covers');
  const recordDialog = <ResearchDialog entry={opened} showDescription={atlas || journey || covers} onClose={() => setOpenedId(undefined)} onPlayAudio={playAudio} onAskLibrarian={askAboutEntry} />;
  const audioModal = <AudioPlayerModal book={audioBook} onClose={() => setAudioBookId(undefined)} onOpenBook={b => { setAudioBookId(undefined); setOpenedId(b.id); }} openBookLabel="View timeline record" />;

  if (covers) return <div className="timeline-shell journey-shell">
    <a className="timeline-skip" href="#cover-periods">Skip to timeline periods</a>
    <LibraryCoverTimeline entries={scoped} collections={collectionCounts} collection={collection} mode={view}
      activeEra={activeEra} allTime={params.get('scope') === 'all'} query={query} journeyUrl={journeyUrl} atlasUrl={atlasUrl} classicUrl={classicUrl} onUpdate={update} onOpen={setOpenedId} onPlayAudio={playAudio} />
    {recordDialog}
    {audioModal}
  </div>;

  if (journey) return <div className="timeline-shell journey-shell">
    <a className="timeline-skip" href="#journey-periods">Skip to timeline navigation</a>
    <LibraryJourney entries={scoped} collections={collectionCounts} collection={collection} mode={view}
      activeEra={activeEra} showUndated={params.get('undated') === '1'} query={query} atlasUrl={atlasUrl} classicUrl={classicUrl} coversUrl={coversUrl}
      onUpdate={update} onOpen={setOpenedId} onPlayAudio={playAudio} />
    {recordDialog}
    {audioModal}
  </div>;

  if (atlas) return <div className="timeline-shell ages-shell">
    <a className="timeline-skip" href="#ages-books">Skip to records</a>
    <header className="journey-header">
      <Link to="/library/" className="journey-brand" aria-label="Acuity Open Library">
        <img src="/tools/icons/library/brand-mark.png" width="36" height="36" alt="" />
        <span>ACUITY <small>OPEN LIBRARY</small></span>
      </Link>
      <nav className="journey-layout-toggle" aria-label="Interactive views">
        <span aria-current="page">Atlas of Ages</span>
        <Link to={journeyUrl}>Journey</Link>
        <Link to={coversUrl}>Cover timeline</Link>
      </nav>
      <nav className="journey-links" aria-label="Reference views">
        <Link className="timeline-atlas-link" to={classicUrl}><List size={15} aria-hidden="true" /> Timeline index</Link>
        <Link to="/library/"><BookOpen size={15} aria-hidden="true" /> Open Library</Link>
      </nav>
    </header>
    <LibraryAges entries={scoped} collections={collectionCounts} collection={collection} mode={view} activeEra={activeEra}
      query={query} onUpdate={update} onOpen={setOpenedId} onPlayAudio={playAudio} classicUrl={classicUrl} />
    {recordDialog}
    {audioModal}
  </div>;

  return <div className="timeline-shell">
    <a className="timeline-skip" href="#timeline-results">Skip to records</a>
    <header className="timeline-header">
      <div className="timeline-wrap timeline-header-inner">
        <a className="timeline-brand" href="https://acuity.institute/" aria-label="Acuity Institute">
          <Hexagon size={22} strokeWidth={1.2} aria-hidden="true" />
          <span>ACUITY <small>INSTITUTE</small></span>
        </a>
        <nav aria-label="Library navigation">
          <Link className="timeline-library-link" to="/library/"><BookOpen size={16} strokeWidth={1.5} aria-hidden="true" /> Open Library</Link>
          <span className="timeline-nav-current" aria-current="page">Timeline</span>
          <Link className="timeline-atlas-link" to={atlasUrl}><Compass size={16} aria-hidden="true" /> Atlas of Ages</Link>
          <Link className="timeline-atlas-link" to={journeyUrl}><Route size={16} aria-hidden="true" /> Journey through time</Link>
        </nav>
      </div>
    </header>
    <main id="main" tabIndex={-1}>
      <div className="timeline-wrap">
        <section className="timeline-hero" aria-labelledby="timeline-title">
          <div className="timeline-orbit" aria-hidden="true"><span>✧</span></div>
          <div className="timeline-intro">
            <div className="timeline-eyebrow">THE ARCHIVE <span /> CHRONOLOGICAL INDEX</div>
            <h1 id="timeline-title">Library <em>timeline.</em></h1>
            <p className="timeline-description">{modes[view].description}</p>
            <div className="timeline-switch" role="group" aria-label="Timeline dates">
              {(Object.keys(modes) as TimelineMode[]).map(mode => {
                const { title, icon: Icon } = modes[mode];
                return <button key={mode} type="button" aria-pressed={view === mode} onClick={() => view !== mode && selectMode(mode)}>
                  <Icon size={17} strokeWidth={1.5} aria-hidden="true" /> {title}
                </button>;
              })}
            </div>
          </div>
          <Chronology entries={scoped} activeEra={activeEra} onSelect={selectEra} />
        </section>

        <section className="timeline-controls" aria-label="Filter library records">
          <div className="timeline-collection-controls">
            <h2 className="timeline-label">Collections</h2>
            <div className="timeline-collections" role="group" aria-label="Library collections">
              <button type="button" aria-pressed={collection === 'all'} onClick={() => selectCollection('all')}>Full library <span>{number.format(entries.length)}</span></button>
              {collectionCounts.map(([name, count]) => <button key={name} type="button" aria-pressed={collection === name} onClick={() => selectCollection(name)}>
                {name} <span>{number.format(count)}</span>
              </button>)}
            </div>
          </div>
          <label className="timeline-search">
            <Search size={18} strokeWidth={1.55} aria-hidden="true" />
            <span className="sr-only">Search titles, authors and dates</span>
            <input type="search" placeholder="Search titles, authors, dates…" value={query} onChange={event => update({ q: event.target.value }, true)} />
          </label>
        </section>

        {featured.length > 0 && <section className="timeline-featured" aria-labelledby="timeline-featured-title">
          <h2 className="timeline-label" id="timeline-featured-title">Featured {activeEra === 'all' ? 'across time' : 'in this period'}</h2>
          <div className="timeline-features">{featured.map(entry => <Feature key={entry.book.id} entry={entry} onOpen={setOpenedId} onPlayAudio={playAudio} />)}</div>
        </section>}

        <section className="timeline-results" id="timeline-results" aria-labelledby="timeline-results-title">
          <div className="timeline-results-head">
            <div>
              <p className="timeline-label">{collection === 'all' ? 'Full library' : collection} · {modes[view].title} dates</p>
              <h2 id="timeline-results-title">{activeLabel}</h2>
            </div>
            <div className="timeline-result-actions">
              <div className="timeline-date-filter" role="group" aria-label="Show records by date availability">
                <button type="button" aria-pressed={activeEra === 'all'} onClick={() => selectEra('all')}>All records</button>
                <button type="button" aria-pressed={activeEra === 'undated'} onClick={() => selectEra('undated')}>Undated <span>{number.format(undated)}</span></button>
              </div>
              <p className="timeline-total" role="status">{number.format(records.length)} {records.length === 1 ? 'record' : 'records'}</p>
            </div>
          </div>
          {records.length === 0 ? <div className="timeline-empty">
            <CalendarDays size={26} strokeWidth={1.2} aria-hidden="true" />
            <h3>No records in this selection</h3>
            <button type="button" onClick={() => update({ collection: '', period: '', q: '' })}>Clear filters</button>
          </div> : <>
            {groupOrder.map(([id, label]) => {
              const items = groups.get(id);
              return items && <section className="timeline-era" key={id} aria-labelledby={`period-${id}`}>
                <h3 id={`period-${id}`}>{label}</h3>
                <ol>{items.map(entry => <EntryRow key={entry.book.id} entry={entry} onOpen={setOpenedId} onPlayAudio={playAudio} />)}</ol>
              </section>;
            })}
            {records.length > limit && <div className="timeline-load">
              <button type="button" onClick={() => setPage({ key: selectionKey, limit: limit + pageSize })}>
                Show {Math.min(records.length - limit, pageSize)} more <ChevronDown size={17} aria-hidden="true" />
              </button>
              <p>Showing {number.format(limit)} of {number.format(records.length)}</p>
            </div>}
          </>}
        </section>
      </div>
    </main>
    <footer className="timeline-wrap timeline-footer">
      <details><summary>How dates are assigned</summary><p>{modes[view].detail} Ranges are positioned at their earlier bound. Undated records remain available in both views.</p></details>
      <Link to="/library/">Browse the Open Library</Link>
    </footer>
    {recordDialog}
    {audioModal}
  </div>;
}
