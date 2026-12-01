import type { TimelineEntry } from '../data/libraryTimeline';

export const coverTimelineInset = 40;
const laneOrder = [0, 2, 1, 3] as const;
const sameLaneSpacing = 64;
const step = sameLaneSpacing / laneOrder.length;

export interface CoverTimelinePin {
  entry: TimelineEntry;
  x: number;
  anchor: number;
  lane: number;
}

type Bounds = readonly [number, number];
const yearCoordinate = (year: number) => year < 0 ? year + 1 : year;

export function coverTimelineYearX(year: number, bounds: Bounds, width: number): number {
  const start = yearCoordinate(bounds[0]);
  const span = yearCoordinate(bounds[1]) - start;
  // Historical chronology moves directly from 1 BCE to 1 CE.
  const fraction = span > 0 ? Math.max(0, Math.min(1, (yearCoordinate(year) - start) / span)) : 0.5;
  return coverTimelineInset + (width - 2 * coverTimelineInset) * fraction;
}

export function positionCovers(entries: TimelineEntry[], bounds?: Bounds, minWidth = 750): {
  width: number;
  pins: CoverTimelinePin[];
} {
  const count = entries.length;
  const width = Math.max(750, Number.isFinite(minWidth) ? minWidth : 750,
    Math.ceil(2 * coverTimelineInset + Math.max(0, count - 1) * (step + 2)));
  if (!count) return { width, pins: [] };
  const first = entries[0].date?.start;
  const last = entries[count - 1].date?.start;
  const low = Number.isFinite(bounds?.[0]) ? bounds![0] : first ?? 0;
  const high = Number.isFinite(bounds?.[1]) ? bounds![1] : last ?? low;
  const domain: Bounds = [Math.min(low, high), Math.max(low, high)];
  const pins = entries.map((entry, index) => {
    const anchor = entry.date
      ? coverTimelineYearX(entry.date.start, domain, width)
      : coverTimelineInset + (count === 1 ? 0.5 : index / (count - 1)) * (width - 2 * coverTimelineInset);
    return { entry, anchor, x: anchor, lane: laneOrder[index % laneOrder.length] };
  });
  if (first === undefined || count === 1) return { width, pins };

  // Subtract the minimum step so collision-free positions become a plain
  // nondecreasing sequence. Pool adjacent violations to minimise total squared
  // displacement while preserving the incoming chronological order.
  const pools: { sum: number; size: number }[] = [];
  pins.forEach((pin, index) => {
    const pool = { sum: pin.anchor - index * step, size: 1 };
    let previous = pools[pools.length - 1];
    while (previous && previous.sum / previous.size > pool.sum / pool.size) {
      pool.sum += previous.sum;
      pool.size += previous.size;
      pools.pop();
      previous = pools[pools.length - 1];
    }
    pools.push(pool);
  });
  let index = 0;
  const lastBase = width - coverTimelineInset - (count - 1) * step;
  for (const pool of pools) {
    const base = Math.min(lastBase, Math.max(coverTimelineInset, pool.sum / pool.size));
    const limit = index + pool.size;
    for (; index < limit; index++) pins[index].x = base + index * step;
  }
  return { width, pins };
}
