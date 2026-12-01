import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, Compass, Library, List, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { eras, type TimelineEntry, type TimelineMode } from '../data/libraryTimeline';
import AgesBookshelf from './AgesBookshelf';
import AgesConstellation from './AgesConstellation';
import './libraryAges.css';

const scenes = [
  { name: 'Early antiquity', short: 'Early antiquity', art: 'early', position: 0 },
  { name: 'Classical antiquity', short: 'Classical', art: 'early', position: 50 },
  { name: 'The medieval world', short: 'Medieval', art: 'early', position: 100 },
  { name: 'The early modern world', short: 'Early modern', art: 'modern', position: 0 },
  { name: 'The early nineteenth century', short: '1800–1849', art: 'modern', position: 29 },
  { name: 'The late nineteenth century', short: '1850–1899', art: 'modern', position: 43 },
  { name: 'The early twentieth century', short: '1900–1949', art: 'modern', position: 64 },
  { name: 'The late twentieth century', short: '1950–1999', art: 'modern', position: 83 },
  { name: 'The contemporary world', short: '2000–present', art: 'modern', position: 100 },
] as const;

interface AgesProps {
  entries: TimelineEntry[];
  collections: [string, number][];
  collection: string;
  mode: TimelineMode;
  activeEra: string;
  query: string;
  classicUrl: string;
  onUpdate: (changes: Record<string, string>, replace?: boolean) => void;
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
}

const sceneStyle = (scene: typeof scenes[number]) => ({
  '--ages-art': `url("/media/library-ages/${scene.art}-world.webp")`,
  '--ages-position': `${scene.position}%`,
}) as CSSProperties;

export default function LibraryAges({ entries, collections, collection, mode, activeEra, query, classicUrl, onUpdate, onOpen, onPlayAudio }: AgesProps) {
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of entries) result.set(entry.era, (result.get(entry.era) ?? 0) + 1);
    return result;
  }, [entries]);
  const preferred = mode === 'content' ? 1 : 3;
  const fallback = counts.get(eras[preferred].id) ? preferred : eras.findIndex(era => counts.has(era.id));
  const selected = eras.findIndex(era => era.id === activeEra);
  const index = selected >= 0 ? selected : fallback >= 0 ? fallback : preferred;
  const undated = activeEra === 'undated' || (activeEra === 'all' && fallback === -1 && !!counts.get('undated'));
  const era = eras[index];
  const scene = scenes[index];
  const works = useMemo(() => entries.filter(entry => entry.era === (undated ? 'undated' : era.id)), [entries, undated, era.id]);
  const rail = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number }>();
  useEffect(() => {
    const nav = rail.current;
    const btn = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!btn || !nav || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2;
  }, [index, undated]);
  const select = (next: number, replace = false) => {
    if (next >= 0 && next < eras.length) onUpdate({ period: eras[next].id }, replace);
  };

  return <main id="main" tabIndex={-1} className="ages-main">
    <div className="ages-wrap">
      <div className="ages-titlebar">
        <div className="ages-title-group"><Compass className="ages-compass" size={39} strokeWidth={1.05} aria-hidden="true" />
          <div><h1>Atlas of <em>Ages</em></h1><p>The illustrated Library timeline</p></div>
        </div>
        <div className="ages-filters">
          <div className="ages-mode" role="group" aria-label="Position titles by">
            {(['content', 'publication'] as const).map(value => <button type="button" key={value} aria-pressed={mode === value}
              onClick={() => mode !== value && onUpdate({ view: value === 'content' ? 'content' : '' })}>{value === 'content' ? 'Content' : 'Publication'}</button>)}
          </div>
          <label className="ages-collection"><Library size={16} aria-hidden="true" /><span className="sr-only">Filter by collection</span>
            <select value={collection} onChange={e => onUpdate({ collection: e.target.value === 'all' ? '' : e.target.value, period: '' })}>
              <option value="all">Full library</option>
              {collections.map(([name]) => <option key={name} value={name}>{name}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" />
          </label>
          <label className="ages-search">
            <Search size={15} aria-hidden="true" />
            <span className="sr-only">Search titles, authors and dates</span>
            <input type="search" placeholder="Find a work…" value={query} onChange={event => onUpdate({ q: event.target.value }, true)} />
          </label>
          {!!counts.get('undated') && <button type="button" className="ages-undated-btn" aria-pressed={undated}
            onClick={() => onUpdate({ period: undated ? '' : 'undated' })}>
            Undated <span>{counts.get('undated')!.toLocaleString('en')}</span>
          </button>}
        </div>
      </div>
      {query && <button type="button" className="ages-query" onClick={() => onUpdate({ q: '' })}>Clear search “{query}” <X size={14} /></button>}
      <section className="ages-gallery" aria-label="Illustrated timeline">
        <div className="ages-stage" style={sceneStyle(scene)}
          onPointerMove={event => {
            if (event.pointerType !== 'mouse' || !frame.current || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
            const rect = event.currentTarget.getBoundingClientRect();
            frame.current.style.setProperty('--ages-drift-x', `${(0.5 - (event.clientX - rect.left) / rect.width) * 10}px`);
            frame.current.style.setProperty('--ages-drift-y', `${(0.5 - (event.clientY - rect.top) / rect.height) * 6}px`);
          }}
          onPointerLeave={() => {
            frame.current?.style.removeProperty('--ages-drift-x');
            frame.current?.style.removeProperty('--ages-drift-y');
          }}
          onTouchStart={e => { const pt = e.touches[0]; touch.current = (e.target as HTMLElement).closest('button,a,input,[role="dialog"]') ? undefined : { x: pt.clientX, y: pt.clientY }; }}
          onTouchCancel={() => { touch.current = undefined; }}
          onTouchEnd={e => {
            const start = touch.current; touch.current = undefined;
            if (!start || undated) return;
            const x = e.changedTouches[0].clientX - start.x;
            if (Math.abs(x) > 70 && Math.abs(x) > 1.8 * Math.abs(e.changedTouches[0].clientY - start.y)) select(index + (x < 0 ? 1 : -1));
          }}>
          <div className="ages-window" ref={frame} aria-hidden="true"><div className="ages-landscape" key={scene.art} /></div>
          <div className="ages-sceneshade" aria-hidden="true" />
          <div className="ages-scene-head">
            <p className="ages-dateline"><span />{undated ? 'Date unassigned' : era.label}</p>
            <h2>{undated ? 'Undated works' : scene.name}</h2>
            <p className="ages-tally">{works.length.toLocaleString('en')} {works.length === 1 ? 'title' : 'titles'} · {mode === 'content' ? 'Content chronology' : 'Publication chronology'}</p>
          </div>
          <div className="ages-chart-region">
            {!undated && works.length > 0 && <p className="ages-point-guide"><span aria-hidden="true">✧</span> Select a point to explore its titles</p>}
            {!undated && works.length > 0 ? <AgesConstellation key={era.id + mode + collection} entries={works} eraIndex={index} onOpen={onOpen} onPlayAudio={onPlayAudio} />
              : <div className="ages-chart-empty"><BookOpen size={21} strokeWidth={1.3} /><p>{undated ? 'These works await a dated placement. Browse their records below.' : 'No titles are dated to this period in this selection.'}</p></div>}
          </div>
        </div>
        <nav className="ages-navigation" aria-label="Move through historical periods">
          <div className="ages-range-row">
            <div className="ages-stepper">
              <button type="button" aria-label="Previous period" disabled={index === 0 && !undated} onClick={() => select(undated ? index : index - 1)}><ArrowLeft size={17} /></button>
              <button type="button" aria-label="Next period" disabled={index === eras.length - 1 && !undated} onClick={() => select(undated ? index : index + 1)}><ArrowRight size={17} /></button>
            </div>
            <label htmlFor="ages-slider">Period</label>
            <input id="ages-slider" type="range" min="0" max={eras.length - 1} step="1" value={index}
              aria-valuetext={undated ? 'Undated works' : scene.name + ', ' + era.label}
              style={{ '--ages-progress': `${index * 100 / (eras.length - 1)}%` } as CSSProperties}
              onChange={event => select(Number(event.target.value), true)} />
            <span className="ages-slider-output" aria-hidden="true">{undated ? 'Undated' : era.axis}</span>
          </div>
          <div className="ages-rail" ref={rail}>
            {scenes.map((item, i) => <button type="button" key={eras[i].id} style={sceneStyle(item)} aria-pressed={!undated && index === i}
              aria-label={`${item.name}, ${eras[i].label}, ${counts.get(eras[i].id) || 0} titles`} onClick={() => select(i)}>
              <span className="ages-rail-art" aria-hidden="true" /><span>{item.short}</span>
            </button>)}
          </div>
        </nav>
      </section>
      <div id="ages-books" tabIndex={-1}><AgesBookshelf key={[mode, collection, era.id, undated, query].join('/')} entries={works} onOpen={onOpen} onPlayAudio={onPlayAudio} /></div>
      <footer className="ages-footer">
        <p>{mode === 'content' ? 'Content dates follow the historical subject or the composition of the work.' : 'Publication dates follow first publication, or a dated witness or edition where available.'} Ranges begin at their earliest bound. Nearby dates share a point.</p>
        {!!counts.get('undated') && <button type="button" onClick={() => onUpdate({ period: undated ? '' : 'undated' })}>{undated ? 'Return to dated titles' : `Undated titles (${counts.get('undated')})`}</button>}
        <Link to={classicUrl}><List size={15} /> Timeline index</Link>
      </footer>
    </div>
  </main>;
}
