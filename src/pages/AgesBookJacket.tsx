import type { CSSProperties } from 'react';
import type { TimelineEntry } from '../data/libraryTimeline';
import coverIndex from '../data/libraryAgesCovers.json';
import './agesBookshelf.css';

type Artwork = { tile: number; kind: string; source: string };
const covers: Record<string, Artwork> = coverIndex;
const sheetColumns = 8;
const sheetRows = 6;
const tilesPerSheet = sheetColumns * sheetRows;
const sheets = [
  'covers-1-dd35aa3eb3.webp',
  'covers-2-5ac45b31bf.webp',
  'covers-3-c47599d584.webp',
  'covers-4-10c7e8426a.webp',
  'covers-5-bd949eb418.webp',
  'covers-6-ae3abd3cb7.webp',
  'covers-7-3ec6ef9ac3.webp',
  'covers-8-3a6359cbaf.webp',
];
const cloth = ['#25463f', '#733d2d', '#2e4551', '#685534', '#52425a', '#3e5848'];

// eslint-disable-next-line react-refresh/only-export-components -- Both timeline views use the same edition-art lookup.
export function artworkFor({ book }: TimelineEntry) {
  const image = covers[book.id];
  if (!image) return undefined;
  return image.source.startsWith('https://') || book.assets.some(asset => asset.sha256 === image.source) ? image : undefined;
}

export default function BookJacket({ entry }: { entry: TimelineEntry }) {
  const { book } = entry;
  const image = artworkFor(entry);
  if (image) {
    const index = image.tile % tilesPerSheet;
    const style: CSSProperties = {
      backgroundImage: `url(/library/timeline-art/${sheets[Math.floor(image.tile / tilesPerSheet)]})`,
      backgroundPosition: `${(index % sheetColumns) * 100 / (sheetColumns - 1)}% ${Math.floor(index / sheetColumns) * 100 / (sheetRows - 1)}%`,
      backgroundSize: `${sheetColumns * 100}% ${sheetRows * 100}%`,
    };
    return <span className="ages-shelf-jacket ages-shelf-art" style={style} title={image.kind} aria-hidden="true" />;
  }
  const hue = [...book.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % cloth.length;
  return <span aria-hidden="true" className="ages-shelf-jacket ages-shelf-cloth" style={{ backgroundColor: cloth[hue] }}>
    <span className="ages-shelf-stamp">Acuity Library</span>
    <span className="ages-shelf-cover-title" dir="auto">{book.title}</span>
    <span className="ages-shelf-device">✦</span>
    <span className="ages-shelf-imprint">Library binding</span>
  </span>;
}
