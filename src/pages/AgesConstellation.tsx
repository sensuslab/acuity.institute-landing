import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpRight, Headphones, PlayCircle, X } from 'lucide-react';
import { audioActionLabel, audioBadgeLabel, isExplainerVideo } from '../data/library';
import { eras, type TimelineEntry } from '../data/libraryTimeline';
import './agesConstellation.css';

type Props = {
  entries: TimelineEntry[];
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
  eraIndex: number;
};

type Star = { entries: TimelineEntry[]; featured: TimelineEntry; x: number; y: number };
const starHeights = [82, 43, 104, 58, 90, 38, 74];
const axisY = 169;
const yearLabel = (year: number) => year < 0 ? `${-year} BCE` : year < 1000 ? `${year} CE` : String(year);
// Astronomical coordinates keep 1 BCE and 1 CE exactly one year apart.
const coordinate = (year: number) => year < 0 ? year + 1 : year;
const position = (year: number, start: number, end: number) =>
  (coordinate(year) - coordinate(start)) / (coordinate(end) - coordinate(start));

function chartBounds(eraIndex: number, entries: TimelineEntry[]) {
  const era = eras[eraIndex] ?? eras[0];
  const earliest = entries[0]?.date?.start ?? -3000;
  const latest = entries[entries.length - 1]?.date?.start ?? 2000;
  return [
    eraIndex === 0 ? Math.min(-3000, earliest) : eras[eraIndex - 1].through + 1,
    Number.isFinite(era.through) ? era.through : Math.max(new Date().getFullYear(), latest),
  ];
}

function makeStars(entries: TimelineEntry[], start: number, end: number, width: number): Star[] {
  // Keep each title anchored to its actual year. Gather neighbours until there
  // is room for another independent hit target and title label.
  const groups: TimelineEntry[][] = [];
  const distance = width < 540 ? 93 : 134;
  for (const entry of entries) {
    if (!entry.date) continue;
    const previous = groups[groups.length - 1];
    if (previous && (position(entry.date.start, start, end) - position(previous[0].date!.start, start, end)) * width < distance) {
      previous.push(entry);
    } else {
      groups.push([entry]);
    }
  }
  return groups.map((items, index) => {
    const anchorYear = items[0].date!.start;
    // Entries sharing an anchor year can have very long parallel edition names.
    const featured = items.filter(item => item.date!.start === anchorYear)
      .reduce((best, item) => item.book.title.length < best.book.title.length ? item : best);
    return { entries: items, featured, x: position(anchorYear, start, end), y: starHeights[index % starHeights.length] };
  });
}

function axisTicks(start: number, end: number, width: number) {
  const maxTicks = Math.max(2, Math.floor(width / 100));
  const steps = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  const step = steps.find(item => (end - start) / item <= maxTicks) ?? 10000;
  const ticks = [start];
  for (let year = Math.ceil(start / step) * step; year < end; year += step) {
    const labelYear = year === 0 ? 1 : year;
    if ((labelYear - start) / (end - start) * width > 57 && (end - labelYear) / (end - start) * width > 57) {
      ticks.push(labelYear);
    }
  }
  return [...ticks, end];
}

function starLabel(star: Star) {
  const first = star.entries[0].date!.start;
  const last = star.entries[star.entries.length - 1].date!.start;
  return first === last ? yearLabel(first) : `${yearLabel(first)} – ${yearLabel(last)}`;
}

export default function AgesConstellation({ entries, onOpen, onPlayAudio, eraIndex }: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [width, setWidth] = useState(900);
  const [hovered, setHovered] = useState<string>();
  const [groupId, setGroupId] = useState<string>();
  const [start, end] = chartBounds(eraIndex, entries);
  const stars = useMemo(() => makeStars(entries, start, end, width), [entries, start, end, width]);
  const active = stars.find(star => star.featured.book.id === hovered);
  const group = stars.find(star => star.featured.book.id === groupId);
  const ticks = axisTicks(start, end, width);

  useEffect(() => {
    const node = plot.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth || 900);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (group && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!group && dialog.current?.open) dialog.current.close();
  }, [group]);

  function preview(entry?: TimelineEntry) {
    setHovered(entry?.book.id);
  }

  function open(entry: TimelineEntry) {
    preview();
    dialog.current?.close();
    setGroupId(undefined);
    onOpen(entry.book.id);
  }

  return <div className="ages-constellation" aria-label="Interactive chronology" role="group"
    onKeyDown={event => { if (event.key === 'Escape') preview(); }}>
    <div className="ages-starplot" ref={plot}>
      <svg className="ages-star-lines" aria-hidden="true" viewBox={'0 0 ' + width + ' 192'} preserveAspectRatio="none">
        {ticks.map(tick => {
          const x = position(tick, start, end) * width;
          return <path key={tick} className="ages-axis-mark" d={`M${x} 5 V${axisY + 5}`} />;
        })}
        {stars.map(star => <path key={star.featured.book.id} className="ages-star-plumb" d={`M${star.x * width} ${star.y} V${axisY}`} />)}
        <polyline className="ages-star-thread" points={stars.map(star => `${star.x * width},${star.y}`).join(' ')} />
        <path className="ages-star-axis" d={`M0 ${axisY} H${width}`} />
      </svg>
      {ticks.map(tick => <span key={tick} className="ages-star-tick" style={{ left: `${100 * position(tick, start, end)}%` }}>
        {yearLabel(tick)}
      </span>)}
      {stars.map((star, index) => {
        const { featured, x, y } = star;
        const clustered = star.entries.length > 1;
        const label = clustered ? `Explore ${star.entries.length} titles, ${starLabel(star)}` : `${featured.book.title}, ${featured.date!.label}`;
        return <div key={featured.book.id} className={'ages-star' + (x < .12 ? ' ages-star-leading' : x > .88 ? ' ages-star-trailing' : '')}
          style={{ left: `${x * 100}%`, top: y, '--star-delay': Math.min(index, 6) * 40 + 'ms' } as CSSProperties}
          onPointerEnter={event => { if (event.pointerType !== 'touch') preview(featured); }}
          onPointerLeave={() => preview()} onFocus={() => preview(featured)}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) preview(); }}>
          <button type="button" className="ages-star-hit" aria-label={label} aria-haspopup="dialog"
            aria-describedby={active === star ? uid + '-preview' : undefined}
            onClick={() => { if (clustered) { preview(); setGroupId(featured.book.id); } else open(featured); }}>
            <span className="ages-star-core" aria-hidden="true" />
            {clustered && <span className="ages-star-count" aria-hidden="true">+{star.entries.length - 1}</span>}
          </button>
          <button type="button" className="ages-star-tag" onClick={() => open(featured)} aria-label={`Open ${featured.book.title}`}
            aria-describedby={active === star ? uid + '-preview' : undefined}>
            <strong dir="auto">{featured.book.title}</strong>
            <small>{yearLabel(featured.date!.start)}</small>
          </button>
        </div>;
      })}
      {!stars.length && <p className="ages-sky-empty">No dated titles in this selection.</p>}
      {active && <div id={uid + '-preview'} role="tooltip" className={'ages-star-preview' + (active.x < .5 ? ' ages-preview-right' : '')}>
        <span>{active.featured.collection} · {active.featured.date!.label}</span>
        <strong dir="auto">{active.featured.book.title}</strong>
        <p>{active.featured.book.shortDescription || active.featured.book.description || active.featured.date!.basis}</p>
        {active.featured.book.audio && <span className="ages-star-audio-note">
          {isExplainerVideo(active.featured.book.audio) ? <PlayCircle size={12} aria-hidden="true" /> : <Headphones size={12} aria-hidden="true" />}
          {audioBadgeLabel(active.featured.book.audio)}
        </span>}
        {active.entries.length > 1 && <small>Select the point to explore {active.entries.length} associated titles.</small>}
      </div>}
    </div>
    <dialog ref={dialog} className="ages-star-dialog" aria-labelledby={uid + '-group'} onClose={() => setGroupId(undefined)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      {group && <div className="ages-star-dialog-body">
        <button type="button" className="ages-star-close" aria-label="Close associated titles" autoFocus onClick={() => dialog.current?.close()}><X size={20} /></button>
        <p>{group.entries.length} associated titles</p>
        <h2 id={uid + '-group'}>{starLabel(group)}</h2>
        <ul>{group.entries.map(entry => {
          const audio = entry.book.audio;
          const explainer = isExplainerVideo(audio);
          return <li key={entry.book.id} className="ages-star-dialog-row">
            <button type="button" className="ages-star-dialog-open" onClick={() => open(entry)}>
              <span><strong dir="auto">{entry.book.title}</strong><small>{entry.date!.label} · {entry.collection}</small></span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>
            {audio && <button
              type="button"
              className={explainer ? 'ages-star-audio-btn ages-star-audio-btn-explainer' : 'ages-star-audio-btn'}
              aria-label={`${audioActionLabel(audio)} for ${entry.book.title}`}
              title={audioBadgeLabel(audio)}
              onClick={() => {
                preview();
                dialog.current?.close();
                setGroupId(undefined);
                onPlayAudio(entry.book.id);
              }}
            >
              {explainer ? <PlayCircle size={14} aria-hidden="true" /> : <Headphones size={14} aria-hidden="true" />}
              <span>{audioBadgeLabel(audio)}</span>
            </button>}
          </li>;
        })}</ul>
      </div>}
    </dialog>
  </div>;
}
