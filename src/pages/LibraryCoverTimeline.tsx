import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Compass, Headphones, Library, PlayCircle, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { audioActionLabel, audioBadgeLabel, isExplainerVideo } from '../data/library';
import { eras, type TimelineEntry, type TimelineMode } from '../data/libraryTimeline';
import BookJacket from './AgesBookJacket';
import JourneyBackdrop from './JourneyBackdrop';
import { coverTimelineYearX, positionCovers } from './coverTimelineLayout';
import './libraryCoverTimeline.css';

type Props = {
  entries: TimelineEntry[];
  collections: [string, number][];
  collection: string;
  mode: TimelineMode;
  activeEra: string;
  allTime: boolean;
  query: string;
  journeyUrl: string;
  atlasUrl: string;
  classicUrl: string;
  onUpdate: (changes: Record<string, string>, replace?: boolean) => void;
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
};

const count = new Intl.NumberFormat('en');
const axis = 223;
const laneTop = [127, 38, 263, 352];
const jacketHeight = 66;
const eraNames = ['Early antiquity', 'Classical antiquity', 'Medieval world', 'Early modern world', 'Early 19th century', 'Late 19th century',
  'Early 20th century', 'Late 20th century', 'Present day'];

const yearLabel = (year: number) => year < 0 ? `${-year} BCE` : year < 1000 ? `${year} CE` : String(year);

function sectionBounds(index: number, entries: TimelineEntry[]): [number, number] {
  const era = eras[index];
  const start = index === 0 ? Math.min(-3000, entries[0]?.date?.start ?? -3000) : eras[index - 1].through + 1;
  const end = Number.isFinite(era.through) ? era.through : Math.max(new Date().getFullYear(), entries[entries.length - 1]?.date?.start ?? 2000);
  return [start, end];
}

function tickYears([start, end]: [number, number], width: number) {
  const length = end - start;
  const spacing = length / Math.max(3, Math.floor(width / 152));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(value => value >= spacing) ?? 10000;
  const years = [start];
  for (let year = Math.ceil(start / step) * step; year < end; year += step) {
    const label = year === 0 ? 1 : year;
    if (label - start > length * 68 / width && end - label > length * 68 / width) years.push(label);
  }
  return [...years, end];
}

function stemPath(x: number, anchor: number, lane: number) {
  const top = laneTop[lane];
  const upper = top < axis;
  const edge = upper ? top + jacketHeight : top;
  const elbow = upper ? axis - 14 : axis + 28;
  return `M${x} ${edge} V${elbow} L${anchor} ${axis}`;
}

type Preview = { entry: TimelineEntry; left: number; top: number; above: boolean };

function previewFor(entry: TimelineEntry, node: HTMLButtonElement): Preview {
  const rect = node.getBoundingClientRect();
  const width = Math.min(window.innerWidth - 24, 315);
  const left = Math.max(12, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12));
  const above = rect.top >= 250 || rect.bottom + 220 > window.innerHeight;
  return { entry, left, top: above ? rect.top - 12 : rect.bottom + 12, above };
}

export default function LibraryCoverTimeline({ entries, collections, collection, mode, activeEra, allTime, query, journeyUrl, atlasUrl, classicUrl, onUpdate, onOpen, onPlayAudio }: Props) {
  const selection = allTime ? 'all' : activeEra;
  const selectedIndex = eras.findIndex(era => era.id === selection);
  const scroll = useRef<HTMLDivElement>(null);
  const previewTimer = useRef<number>();
  const focusedPin = useRef<{ entry: TimelineEntry; node: HTMLButtonElement }>();
  const [viewport, setViewport] = useState(850);
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const grouped = useMemo(() => {
    const groups = new Map<string, TimelineEntry[]>();
    for (const entry of entries) {
      const works = groups.get(entry.era);
      if (works) works.push(entry);
      else groups.set(entry.era, [entry]);
    }
    return groups;
  }, [entries]);
  const undated = grouped.get('undated')?.length ?? 0;
  const sections = useMemo(() => {
    const items = eras.map((era, index) => ({ id: era.id as string, label: era.label, name: eraNames[index], index }));
    const undatedSection = { id: 'undated', label: 'Undated', name: 'Undated works', index: -1 };
    const shown = selection === 'all'
      ? [...items.filter(item => grouped.has(item.id)), ...(grouped.has('undated') ? [undatedSection] : [])]
      : selection === 'undated'
        ? [undatedSection]
        : items.filter(item => item.id === selection);
    return shown.map(item => {
      const works = grouped.get(item.id) ?? [];
      const bounds = item.index < 0 ? undefined : sectionBounds(item.index, works);
      const plot = positionCovers(works, bounds, shown.length > 1 ? 750 : viewport);
      return { ...item, works, plot, ticks: bounds ? tickYears(bounds, plot.width).map(year => ({
        year, x: coverTimelineYearX(year, bounds, plot.width),
      })) : [], stems: bounds ? plot.pins.map(pin => stemPath(pin.x, pin.anchor, pin.lane)).join(' ') : '' };
    });
  }, [grouped, selection, viewport]);
  const visibleCount = sections.reduce((sum, section) => sum + section.works.length, 0);
  const scrollWidth = sections.reduce((sum, section) => sum + section.plot.width, 0);
  const scrollRange = Math.max(0, scrollWidth - viewport);
  const sectionKey = [selection, mode, collection, query].join('|');

  useEffect(() => {
    const node = scroll.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setViewport(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => window.clearTimeout(previewTimer.current), []);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = 0;
    setProgress(0);
    focusedPin.current = undefined;
    window.clearTimeout(previewTimer.current);
    setPreview(undefined);
  }, [sectionKey]);

  const clearPreview = () => {
    window.clearTimeout(previewTimer.current);
    setPreview(undefined);
  };
  const scheduleClear = () => {
    window.clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(clearPreview, 155);
  };
  const previewOpen = !!preview;
  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        focusedPin.current = undefined;
        window.clearTimeout(previewTimer.current);
        setPreview(undefined);
      }
    };
    const alignPreview = () => {
      const focus = focusedPin.current;
      const bounds = focus?.node.getBoundingClientRect();
      const visible = bounds && bounds.bottom > 0 && bounds.top < window.innerHeight;
      setPreview(focus && visible ? previewFor(focus.entry, focus.node) : undefined);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', alignPreview);
    window.addEventListener('resize', alignPreview);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', alignPreview);
      window.removeEventListener('resize', alignPreview);
    };
  }, [previewOpen]);

  const showPreview = (entry: TimelineEntry, node: HTMLButtonElement) => {
    window.clearTimeout(previewTimer.current);
    setPreview(previewFor(entry, node));
  };

  const setSelection = (value: string) => {
    if (value === selection) return;
    if (value === 'all') onUpdate({ scope: 'all' });
    else onUpdate({ period: value, scope: '' });
  };
  const move = (direction: number) => {
    if (!scroll.current) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    scroll.current.scrollBy({ left: direction * viewport * .72, behavior });
  };

  return <main id="main" className="cover-timeline" tabIndex={-1}>
    <div className="cover-scenery" aria-hidden="true"><JourneyBackdrop index={selectedIndex >= 0 ? selectedIndex : 1} /></div>
    <header className="journey-header">
      <Link to="/library/" className="journey-brand" aria-label="Acuity Open Library">
        <img src="/tools/icons/library/brand-mark.png" width="36" height="36" alt="" />
        <span>ACUITY <small>OPEN LIBRARY</small></span>
      </Link>
      <nav className="journey-layout-toggle" aria-label="Journey layout">
        <Link to={journeyUrl}>Journey</Link>
        <span aria-current="page">Cover timeline</span>
      </nav>
      <nav className="journey-links" aria-label="Other timeline views">
        <Link to={atlasUrl}><Compass size={15} aria-hidden="true" /> Atlas of Ages</Link>
        <Link to={classicUrl}>Timeline index</Link>
      </nav>
    </header>
    <div className="cover-wrap">
      <div className="cover-title-row">
        <div>
          <h1>Cover <em>timeline</em></h1>
          <p>Explore dates, descriptions and editions from the book covers.</p>
        </div>
        <div className="cover-filters" aria-label="Filter works">
          <div className="journey-basis" role="group" aria-label="Date basis">
            <button type="button" aria-pressed={mode === 'content'} onClick={() => mode !== 'content' && onUpdate({ view: 'content' })}>Content</button>
            <button type="button" aria-pressed={mode === 'publication'} onClick={() => mode !== 'publication' && onUpdate({ view: '' })}>Publication</button>
          </div>
          <label className="journey-collection">
            <Library size={15} aria-hidden="true" /><span className="sr-only">Filter by collection</span>
            <select value={collection} onChange={event => onUpdate({ collection: event.target.value === 'all' ? '' : event.target.value })}>
              <option value="all">Full library</option>
              {collections.map(([name]) => <option key={name} value={name}>{name}</option>)}
            </select>
            <ChevronDown size={13} aria-hidden="true" />
          </label>
          <label className="cover-search">
            <Search size={15} aria-hidden="true" /><span className="sr-only">Search titles, authors and dates</span>
            <input type="search" placeholder="Find a work…" value={query} onChange={event => onUpdate({ q: event.target.value }, true)} />
          </label>
        </div>
      </div>

      <nav id="cover-periods" className="cover-periods" aria-label="Cover timeline periods" tabIndex={-1}>
        <button type="button" aria-pressed={selection === 'all'} onClick={() => setSelection('all')}>All time</button>
        <label className="cover-period-picker"><span className="sr-only">Select a section</span>
          <select value={selection} onChange={event => setSelection(event.target.value)}>
            <option value="all">All periods</option>
            {eras.map((era, index) => <option key={era.id} value={era.id}>{eraNames[index]} · {era.axis}</option>)}
            {(undated > 0 || selection === 'undated') && <option value="undated">Undated</option>}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <div className="cover-period-buttons">
          {eras.map(era => <button type="button" key={era.id} aria-pressed={selection === era.id}
            aria-label={era.label} onClick={() => setSelection(era.id)}>{era.axis}</button>)}
        </div>
        {(undated > 0 || selection === 'undated') && <button className="cover-undated" type="button" aria-pressed={selection === 'undated'}
          onClick={() => setSelection('undated')}>Undated <small>{count.format(undated)}</small></button>}
      </nav>

      <section className="cover-chart" aria-label="Works plotted on the timeline">
        <div className="cover-chart-head">
          <p role="status">{count.format(visibleCount)} {visibleCount === 1 ? 'work' : 'works'} <span>· {selection === 'all' ? 'All time' : sections[0]?.label}</span></p>
          <p>{scrollRange > 0 ? 'Pan to explore' : 'Select a cover to open its record'}</p>
        </div>
        <div className="cover-scroll" ref={scroll} tabIndex={0} role="region" aria-label="Horizontally scrollable cover timeline"
          onScroll={event => {
            setProgress(event.currentTarget.scrollLeft);
            const current = focusedPin.current;
            const bounds = event.currentTarget.getBoundingClientRect();
            const pin = current?.node.getBoundingClientRect();
            if (current && pin && pin.right > bounds.left && pin.left < bounds.right) showPreview(current.entry, current.node);
            else clearPreview();
          }}>
          {sections.length === 0 && <p className="cover-no-matches">No dated works match this selection.</p>}
          {sections.map(section => <section key={section.id} className="cover-section" aria-label={section.label}
            style={{ width: section.plot.width } as CSSProperties}>
            <span className="cover-era-name">{section.name}</span>
            <span className="cover-axis" aria-hidden="true" />
            {section.stems && <svg className="cover-stems" aria-hidden="true" width={section.plot.width} height="436">
              <path d={section.stems} />
              {section.plot.pins.filter(pin => pin.entry.book.id === preview?.entry.book.id).map(pin =>
                <path className="cover-active-stem" key={pin.entry.book.id} d={stemPath(pin.x, pin.anchor, pin.lane)} />)}
            </svg>}
            {section.ticks.map(({ x, year }) => <span className="cover-tick" key={year} style={{ left: x, top: axis }}>
              <i aria-hidden="true" /><span>{yearLabel(year)}</span>
            </span>)}
            <ol className="cover-pins">
              {section.plot.pins.map(({ entry, x, lane }) => {
                const audio = entry.book.audio;
                const explainer = isExplainerVideo(audio);
                return <li key={entry.book.id} style={{ left: x, top: laneTop[lane] }}>
                  <button type="button" className="cover-pin" aria-haspopup="dialog"
                    aria-label={`${entry.book.title} · ${entry.date?.label ?? 'Undated'}${audio ? ` · ${audioBadgeLabel(audio)}` : ''}`}
                    aria-describedby={entry.book.id === preview?.entry.book.id ? 'cover-preview' : undefined}
                    onPointerEnter={event => { if (event.pointerType !== 'touch') showPreview(entry, event.currentTarget); }}
                    onPointerLeave={() => { if (focusedPin.current?.entry !== entry) scheduleClear(); }}
                    onFocus={event => {
                      if (!event.currentTarget.matches(':focus-visible')) return;
                      focusedPin.current = { entry, node: event.currentTarget };
                      showPreview(entry, event.currentTarget);
                    }}
                    onBlur={() => { focusedPin.current = undefined; clearPreview(); }}
                    onClick={() => { clearPreview(); onOpen(entry.book.id); }}>
                    <BookJacket entry={entry} />
                    {audio && <span className={explainer ? 'cover-pin-audio cover-pin-audio-explainer' : 'cover-pin-audio'} aria-hidden="true">
                      {explainer ? <PlayCircle size={10} /> : <Headphones size={10} />}
                    </span>}
                  </button>
                </li>;
              })}
            </ol>
            {!section.works.length && <p className="cover-empty">No works in this selection.</p>}
          </section>)}
        </div>
        {scrollRange > 0 && <div className="cover-pan">
          <button type="button" aria-label="Pan backward" onClick={() => move(-1)} disabled={progress < 1}><ArrowLeft size={17} /></button>
          <input type="range" min="0" max={Math.ceil(scrollRange)} value={Math.round(progress)} aria-label="Timeline position"
            onChange={event => { if (scroll.current) scroll.current.scrollLeft = Number(event.target.value); }} />
          <button type="button" aria-label="Pan forward" onClick={() => move(1)} disabled={progress >= scrollRange - 1}><ArrowRight size={17} /></button>
        </div>}
        {preview && <div id="cover-preview" className={'cover-preview' + (preview.above ? ' cover-preview-above' : '')} role="tooltip"
          style={{ left: preview.left, top: preview.top }}
          onPointerEnter={() => window.clearTimeout(previewTimer.current)} onPointerLeave={scheduleClear}>
          <p>{preview.entry.collection} · {preview.entry.date?.label ?? 'Undated'}</p>
          <strong dir="auto">{preview.entry.book.title}</strong>
          {preview.entry.book.author && preview.entry.book.author !== 'Unknown' && <small>{preview.entry.book.author}</small>}
          <div>{preview.entry.book.shortDescription || preview.entry.book.description || preview.entry.date?.basis}</div>
          {preview.entry.book.audio && <button
            type="button"
            className={isExplainerVideo(preview.entry.book.audio) ? 'cover-audio-badge cover-audio-badge-explainer' : 'cover-audio-badge'}
            aria-label={`${audioActionLabel(preview.entry.book.audio)} for ${preview.entry.book.title}`}
            onClick={() => {
              const id = preview.entry.book.id;
              clearPreview();
              onPlayAudio(id);
            }}
          >
            {isExplainerVideo(preview.entry.book.audio) ? <PlayCircle size={13} aria-hidden="true" /> : <Headphones size={13} aria-hidden="true" />}
            <span>{audioBadgeLabel(preview.entry.book.audio)}</span>
          </button>}
        </div>}
      </section>
      <footer className="cover-footer">
        <p>{selection === 'undated' ? 'These works have no date assigned in this view.' : <>
          {selection === 'all' && `Each period has its own date scale${grouped.has('undated') ? ' (including undated works at the end)' : ''}. `}A cover’s line points to the earliest date in its range.
        </>}</p>
      </footer>
    </div>
  </main>;
}
