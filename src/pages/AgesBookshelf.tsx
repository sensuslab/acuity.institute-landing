import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Headphones, PlayCircle } from 'lucide-react';
import { audioActionLabel, audioBadgeLabel, isExplainerVideo } from '../data/library';
import type { TimelineEntry } from '../data/libraryTimeline';
import BookJacket, { artworkFor } from './AgesBookJacket';

// Physical scans and edition covers take precedence over service-generated digital jackets at a shared date.
function artworkRank(entry: TimelineEntry) {
  const image = artworkFor(entry);
  if (!image) return 0;
  return image.kind === 'Gutenberg ebook jacket' ? 1 : 2;
}

interface BookshelfProps {
  entries: TimelineEntry[];
  onOpen: (id: string) => void;
  onPlayAudio: (id: string) => void;
}

export default function AgesBookshelf({ entries, onOpen, onPlayAudio }: BookshelfProps) {
  const headingId = useId();
  const trackId = useId();
  const track = useRef<HTMLOListElement>(null);
  const [capacity, setCapacity] = useState(5);
  const [page, setPage] = useState({ selection: '', start: 0 });
  // Stable ordering keeps the catalogue sequence for books with equally ranked dates and artwork.
  const ordered = useMemo(() => [...entries].sort((a, b) => {
    const dateA = a.date?.start ?? Infinity;
    const dateB = b.date?.start ?? Infinity;
    return dateA === dateB ? artworkRank(b) - artworkRank(a) : dateA - dateB;
  }), [entries]);
  const selection = ordered.map(entry => entry.book.id).join('|');
  const start = page.selection === selection ? Math.floor(page.start / capacity) * capacity : 0;
  const end = Math.min(start + capacity, entries.length);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const preventTapUntil = useRef(0);

  useEffect(() => {
    const list = track.current;
    if (!list) return;
    const measure = () => setCapacity(Math.max(1, Math.min(9, Math.floor((list.clientWidth + 16) / 134))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const turn = (direction: number) => {
    const next = start + direction * capacity;
    if (next >= 0 && next < entries.length) setPage({ selection, start: next });
  };

  const audioCount = useMemo(() => entries.filter(entry => !!entry.book.audio).length, [entries]);

  return <section className="ages-shelf" aria-labelledby={headingId}>
    <div className="ages-shelf-heading">
      <div>
        <h2 id={headingId}>{entries.length && entries.every(entry => !entry.date) ? 'Undated works' : 'Books in this period'}</h2>
        {audioCount > 0 && <p className="ages-shelf-sub">{audioCount.toLocaleString('en')} with audio or explainer companions</p>}
      </div>
      <div className="ages-shelf-pagination">
        <span aria-live="polite" aria-atomic="true">{entries.length > 0 ? `${start + 1}–${end} of ${entries.length}` : '0 titles'}</span>
        {entries.length > capacity && <>
          <button aria-label="Previous books" aria-controls={trackId} type="button" disabled={!start} onClick={() => turn(-1)}><ArrowLeft size={16} /></button>
          <button aria-label="Next books" aria-controls={trackId} type="button" disabled={end === entries.length} onClick={() => turn(1)}><ArrowRight size={16} /></button>
        </>}
      </div>
    </div>
    <ol id={trackId} ref={track} className="ages-shelf-track" style={{ '--shelf-capacity': capacity } as CSSProperties} start={start + 1}
      onTouchStart={event => { const touch = event.touches[0]; gesture.current = touch && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null; }}
      onTouchCancel={() => { gesture.current = null; }}
      onTouchEnd={event => {
        const origin = gesture.current;
        gesture.current = null;
        if (!origin || !event.changedTouches[0]) return;
        const dx = event.changedTouches[0].clientX - origin.x;
        const dy = event.changedTouches[0].clientY - origin.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > 1.6 * Math.abs(dy)) {
          preventTapUntil.current = performance.now() + 350;
          turn(dx < 0 ? 1 : -1);
        }
      }}>
      {ordered.slice(start, end).map(entry => {
        const audio = entry.book.audio;
        const explainer = isExplainerVideo(audio);
        return <li key={entry.book.id}>
          <button type="button" className="ages-shelf-card" aria-label={`Details for ${entry.book.title}`}
            aria-description={entry.book.shortDescription || entry.book.description}
            onClick={() => { if (performance.now() >= preventTapUntil.current) onOpen(entry.book.id); }}>
            <span className="ages-shelf-figure">
              <BookJacket entry={entry} />
              <span className="ages-shelf-note" aria-hidden="true">
                <span>{entry.book.shortDescription || entry.book.description || entry.book.author || entry.collection}</span>
                <small>{artworkFor(entry)?.kind ?? 'Library binding'}</small>
              </span>
            </span>
            <span className="ages-shelf-meta">{entry.date?.label ?? 'Undated'}</span>
            <span className="ages-shelf-title" dir="auto">{entry.book.title}</span>
          </button>
          {audio && <button
            type="button"
            className={explainer ? 'ages-audio-badge ages-audio-badge-explainer' : 'ages-audio-badge'}
            aria-label={`${audioActionLabel(audio)} for ${entry.book.title}`}
            onClick={() => { if (performance.now() >= preventTapUntil.current) onPlayAudio(entry.book.id); }}
          >
            {explainer ? <PlayCircle size={12} aria-hidden="true" /> : <Headphones size={12} aria-hidden="true" />}
            <span>{audioBadgeLabel(audio)}</span>
          </button>}
        </li>;
      })}
    </ol>
    {entries.length === 0 && <p className="ages-shelf-empty">No titles match this period and collection.</p>}
  </section>;
}
