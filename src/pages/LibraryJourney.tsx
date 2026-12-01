import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, ChevronDown, Compass, Headphones, PlayCircle, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { audioActionLabel, audioBadgeLabel, isExplainerVideo } from '../data/library';
import { eras, featuredTimelineEntries, matchesTimelineQuery, type TimelineEntry, type TimelineMode } from '../data/libraryTimeline';
import BookJacket, { artworkFor } from './AgesBookJacket';
import JourneyBackdrop from './JourneyBackdrop';
import './libraryJourney.css';

const scenes = [
  { lead: 'The first', accent: 'written worlds', description: 'Creation stories, hymns and wisdom traditions from the ancient world.' },
  { lead: 'Classical', accent: 'antiquity', description: 'Philosophy, poetry and sacred traditions across the ancient world.' },
  { lead: 'The medieval', accent: 'world', description: 'Manuscripts, mystical writing and the transmission of sacred texts.' },
  { lead: 'The early', accent: 'modern world', description: 'A world of print, new cosmologies and debates about the nature of knowledge.' },
  { lead: 'The age of', accent: 'revolutions', description: 'Romantic thought, new editions and reappraisals of older traditions.' },
  { lead: 'New readers,', accent: 'older worlds', description: 'Translations, comparative studies and the renewed study of esoteric traditions.' },
  { lead: 'The early', accent: 'twentieth century', description: 'New approaches to consciousness, symbolism and spiritual life.' },
  { lead: 'The late', accent: 'twentieth century', description: 'Scholarship and independent voices revisit older texts and ideas.' },
  { lead: 'The Library', accent: 'today', description: 'Recent publications, new editions and original work from Acuity.' },
] as const;

type Props = {
  entries: TimelineEntry[];
  collections: [string, number][];
  collection: string;
  mode: TimelineMode;
  activeEra: string;
  showUndated: boolean;
  query: string;
  atlasUrl: string;
  classicUrl: string;
  coversUrl: string;
  onUpdate: (changes: Record<string, string>, replace?: boolean) => void;
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
};

const last = eras.length - 1;
const count = new Intl.NumberFormat('en');

function JourneyBooks({ entries, title, open, onClose, onOpen, onPlayAudio }: {
  entries: TimelineEntry[];
  title: string;
  open: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
}) {
  const node = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const results = useMemo(() => entries.filter(entry => matchesTimelineQuery(entry, search)), [entries, search]);
  useEffect(() => {
    const dialog = node.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return <dialog ref={node} className="journey-drawer" aria-labelledby="journey-drawer-title"
    onClose={() => { setSearch(''); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) node.current?.close(); }}>
    <div className="journey-drawer-inner">
      <header>
        <div><p className="journey-overline">Acuity Open Library</p><h2 id="journey-drawer-title">{title}</h2></div>
        <button type="button" aria-label="Close works" onClick={() => node.current?.close()} autoFocus><X size={21} /></button>
      </header>
      <label>
        <span className="sr-only">Find a work in this selection</span>
        <input type="search" placeholder="Find a title or author…" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <p className="journey-drawer-count" role="status">{count.format(results.length)} {results.length === 1 ? 'title' : 'titles'}</p>
      <ul>{results.map(entry => {
        const audio = entry.book.audio;
        const explainer = isExplainerVideo(audio);
        return <li key={entry.book.id} className="journey-drawer-row">
          <button type="button" className="journey-drawer-open" onClick={() => { node.current?.close(); onOpen(entry.book.id); }}>
            <span><strong dir="auto">{entry.book.title}</strong><small>{[entry.book.author !== 'Unknown' && entry.book.author, entry.collection].filter(Boolean).join(' · ')}</small></span>
            <span className="journey-drawer-date">{entry.date?.label ?? 'Undated'}</span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </button>
          {audio && <button
            type="button"
            className={explainer ? 'journey-drawer-audio journey-drawer-audio-explainer' : 'journey-drawer-audio'}
            aria-label={`${audioActionLabel(audio)} for ${entry.book.title}`}
            onClick={() => {
              node.current?.close();
              onPlayAudio(entry.book.id);
            }}
          >
            {explainer ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />}
            <span>{audioBadgeLabel(audio)}</span>
          </button>}
        </li>;
      })}</ul>
    </div>
  </dialog>;
}

export default function LibraryJourney({ entries, collections, collection, mode, activeEra, showUndated, query, atlasUrl, classicUrl, coversUrl, onUpdate, onOpen, onPlayAudio }: Props) {
  const requested = eras.findIndex(era => era.id === activeEra);
  const index = requested < 0 ? 0 : requested;
  const era = eras[index];
  const scene = scenes[index];
  const scroller = useRef<HTMLDivElement>(null);
  const lastScrollIndex = useRef(-1);
  const [drawerScope, setDrawerScope] = useState<'era' | 'all' | null>(null);
  const works = useMemo(() => entries.filter(entry => entry.era === era.id), [entries, era.id]);
  const undated = useMemo(() => entries.filter(entry => entry.era === 'undated'), [entries]);
  const undatedOpen = showUndated || activeEra === 'undated';
  const featured = useMemo(() => {
    const picks = featuredTimelineEntries(works, mode, false);
    const knownCovers = works.filter(entry => {
      const kind = artworkFor(entry)?.kind;
      return kind === 'Edition cover' || kind === 'Source ebook cover';
    });
    const priority = [...picks.filter(artworkFor), ...knownCovers, ...works.filter(artworkFor), ...picks];
    return [...new Set(priority)].slice(0, 3);
  }, [mode, works]);

  useEffect(() => {
    const scroll = scroller.current;
    if (scroll && lastScrollIndex.current !== index) {
      lastScrollIndex.current = index;
      scroll.scrollTop = (scroll.scrollHeight - scroll.clientHeight) * index / last;
    }
  }, [index]);

  useEffect(() => {
    const scroll = scroller.current;
    if (!scroll) return;
    let height = scroll.clientHeight;
    const observer = new ResizeObserver(() => {
      if (scroll.clientHeight === height) return;
      height = scroll.clientHeight;
      scroll.scrollTop = (scroll.scrollHeight - height) * lastScrollIndex.current / last;
    });
    observer.observe(scroll);
    return () => observer.disconnect();
  }, []);

  const select = (position: number, replace = false) => {
    if (position >= 0 && position <= last && position !== index) onUpdate({ period: eras[position].id, scope: '' }, replace);
  };
  const readScroll = () => {
    const scroll = scroller.current;
    if (!scroll || undatedOpen) return;
    const travel = scroll.scrollHeight - scroll.clientHeight;
    if (travel < 1) return;
    const next = Math.max(0, Math.min(last, Math.round(scroll.scrollTop * last / travel)));
    if (next === lastScrollIndex.current) return;
    lastScrollIndex.current = next;
    if (next !== index) select(next, true);
  };
  const selectMode = (value: TimelineMode) => onUpdate({ view: value === 'content' ? 'content' : '' });
  const closeDrawer = () => {
    setDrawerScope(null);
    if (undatedOpen) onUpdate(activeEra === 'undated' ? { period: '', undated: '' } : { undated: '' }, true);
  };

  return <main className="journey-main" id="main" tabIndex={-1}>
    <div className="journey-scroll" ref={scroller} onScroll={readScroll} tabIndex={0} aria-label="Scroll through the Library timeline">
      <div className="journey-track" style={{ '--journey-last': last } as CSSProperties}>
        <div className="journey-view">
          <JourneyBackdrop index={index} />
          <div className="journey-shade" aria-hidden="true" />
          <header className="journey-header">
            <Link to="/library/" className="journey-brand" aria-label="Acuity Open Library">
              <img src="/tools/icons/library/brand-mark.png" width="36" height="36" alt="" />
              <span>ACUITY <small>OPEN LIBRARY</small></span>
            </Link>
            <nav className="journey-layout-toggle" aria-label="Journey layout">
              <span aria-current="page">Journey</span>
              <Link to={coversUrl}>Cover timeline</Link>
            </nav>
            <nav className="journey-links" aria-label="Other timeline views">
              <Link to={atlasUrl}><Compass size={15} aria-hidden="true" /> Atlas of Ages</Link>
              <Link to={classicUrl}>Timeline index <ArrowUpRight size={14} aria-hidden="true" /></Link>
            </nav>
          </header>

          <div className="journey-body">
            <section className="journey-intro" aria-labelledby="journey-title">
              <h1 id="journey-title" className="journey-overline">Journey through time</h1>
              <p className="sr-only" role="status">{era.label} · {count.format(works.length)} {works.length === 1 ? 'work' : 'works'}</p>
              <div className="journey-scene" key={era.id}>
                <p className="journey-date">{era.label}</p>
                <h2>{scene.lead}<br /><em>{scene.accent}</em></h2>
                <p className="journey-description">{scene.description}</p>
              </div>
            </section>

            <section className="journey-reading" aria-label="Works in this period">
              <div className="journey-reading-head">
                <h2>{count.format(works.length)} {works.length === 1 ? 'work' : 'works'} in this period</h2>
                {works.length > 0 && <button type="button" onClick={() => setDrawerScope('era')} aria-haspopup="dialog">Browse all <ArrowUpRight size={16} aria-hidden="true" /></button>}
              </div>
              {featured.length > 0 && <ul className="journey-books" key={era.id + mode + collection}>
                {featured.map(entry => {
                  const audio = entry.book.audio;
                  const explainer = isExplainerVideo(audio);
                  return <li key={entry.book.id}>
                    <button type="button" className="journey-book-open" aria-haspopup="dialog" onClick={() => onOpen(entry.book.id)}
                      title={entry.book.shortDescription || entry.book.description}>
                      <BookJacket entry={entry} />
                      <span className="journey-book-caption">
                        <span className="journey-book-date">{entry.date?.label}</span>
                        <strong dir="auto">{entry.book.title}</strong>
                      </span>
                    </button>
                    {audio && <button
                      type="button"
                      className={explainer ? 'journey-audio-badge journey-audio-badge-explainer' : 'journey-audio-badge'}
                      aria-label={`${audioActionLabel(audio)} for ${entry.book.title}`}
                      onClick={() => onPlayAudio(entry.book.id)}
                    >
                      {explainer ? <PlayCircle size={12} aria-hidden="true" /> : <Headphones size={12} aria-hidden="true" />}
                      <span>{audioBadgeLabel(audio)}</span>
                    </button>}
                  </li>;
                })}
              </ul>}
              {works.length === 0 && <div className="journey-empty">
                <p>No {mode === 'content' ? 'content' : 'publication'} dates in this period{collection !== 'all' ? ' for this collection' : ''}.</p>
                <button type="button" onClick={() => selectMode(mode === 'content' ? 'publication' : 'content')}>
                  Show {mode === 'content' ? 'publication' : 'content'} dates
                </button>
              </div>}
            </section>
          </div>

          <div className="journey-console">
            <div className="journey-controls">
              <div className="journey-basis" role="group" aria-label="Date basis">
                {(['content', 'publication'] as const).map(value => <button type="button" key={value} aria-pressed={mode === value}
                  onClick={() => value !== mode && selectMode(value)}>
                  {value === 'content' ? 'Content' : 'Publication'}
                </button>)}
              </div>
              <label className="journey-collection">
                <BookOpen size={15} aria-hidden="true" /><span className="sr-only">Filter by collection</span>
                <select value={collection} onChange={event => onUpdate({ collection: event.target.value === 'all' ? '' : event.target.value })}>
                  <option value="all">Full library</option>
                  {collections.map(([name]) => <option key={name} value={name}>{name}</option>)}
                </select>
                <ChevronDown size={13} aria-hidden="true" />
              </label>
              {query && <button type="button" className="journey-query" onClick={() => onUpdate({ q: '' })}>Clear search <X size={13} /></button>}
              <button type="button" className="journey-all-works" aria-haspopup="dialog" onClick={() => setDrawerScope('all')}>
                <Search size={13} aria-hidden="true" /> Search all <span>{count.format(entries.length)}</span>
              </button>
              <span className="journey-scroll-hint"><ArrowDown size={14} aria-hidden="true" /> Scroll to travel</span>
              {undated.length > 0 && <button type="button" className="journey-undated"
                aria-haspopup="dialog" onClick={() => onUpdate({ undated: '1' })}>Undated <span>{count.format(undated.length)}</span></button>}
            </div>
            <nav className="journey-nav" id="journey-periods" tabIndex={-1} aria-label="Timeline periods">
              <button type="button" className="journey-arrow" aria-label="Previous period" disabled={index === 0} onClick={() => select(index - 1)}>
                <ArrowLeft size={19} aria-hidden="true" />
              </button>
              <div className="journey-navigation">
                <input type="range" min="0" max={last} step="1" value={index} aria-label="Period"
                  aria-valuetext={era.label} style={{ '--journey-progress': `${index * 100 / last}%` } as CSSProperties}
                  onChange={event => select(Number(event.target.value), true)} />
                <div className="journey-periods">
                  {eras.map((item, position) => <button type="button" key={item.id} aria-pressed={position === index}
                    aria-label={item.label} title={item.label} onClick={() => select(position)}>
                    <span aria-hidden="true" /><small>{item.axis}</small>
                  </button>)}
                </div>
              </div>
              <button type="button" className="journey-arrow" aria-label="Next period" disabled={index === last} onClick={() => select(index + 1)}>
                <ArrowRight size={19} aria-hidden="true" />
              </button>
            </nav>
          </div>
        </div>
      </div>
    </div>
    <JourneyBooks
      entries={undatedOpen ? undated : drawerScope === 'all' ? entries : works}
      title={undatedOpen ? 'Undated works' : drawerScope === 'all' ? `All records (${count.format(entries.length)})` : era.label}
      open={drawerScope !== null || undatedOpen}
      onClose={closeDrawer}
      onOpen={onOpen}
      onPlayAudio={onPlayAudio}
    />
  </main>;
}
