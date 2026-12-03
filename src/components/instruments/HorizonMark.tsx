/**
 * Brand marks for instruments that have no supplied PNG yet (WisdomVault, Apollo, Acuity.One).
 * Drawn to match /public/tools/icons/<tool>/brand-mark.png: a thin gold hexagon frame,
 * a single central line glyph and a glowing orb. Glyphs follow one.acuity.institute's icon set.
 */
export type HorizonKind = 'wisdomvault' | 'apollo' | 'one';

const GLYPHS: Record<HorizonKind, JSX.Element> = {
  // one.acuity.institute #i-vault: an arched vault door with a keyhole
  wisdomvault: <>
    <path d="M42 94V60a22 22 0 0 1 44 0v34Z" strokeWidth="2.2" />
    <path d="M50 94V62a14 14 0 0 1 28 0v32" strokeWidth="1.2" opacity=".55" />
    <circle cx="64" cy="70" r="6" strokeWidth="1.8" />
    <path d="M64 76v8" strokeWidth="1.8" />
  </>,
  // A personal agent carrying one request across the tools: an orb with three orbiting paths
  apollo: <>
    <ellipse cx="64" cy="64" rx="28" ry="11" strokeWidth="1.4" transform="rotate(-28 64 64)" />
    <ellipse cx="64" cy="64" rx="28" ry="11" strokeWidth="1.4" transform="rotate(28 64 64)" />
    <circle cx="64" cy="64" r="14" strokeWidth="2" />
    <circle cx="89" cy="50" r="2.6" fill="currentColor" stroke="none" />
    <circle cx="39" cy="50" r="2.6" fill="currentColor" stroke="none" />
  </>,
  // one.acuity.institute acuity-mark: a hexagonal prism crowned with an orb
  one: <>
    <path d="M64 44 86 56.5v25L64 94 42 81.5v-25Z" strokeWidth="2" />
    <path d="M42 56.5 64 69l22-12.5M64 69v25" strokeWidth="1.4" opacity=".75" />
  </>,
};

export default function HorizonMark({ kind, className = '' }: { kind: HorizonKind; className?: string }) {
  const orbY = kind === 'one' ? 34 : kind === 'wisdomvault' ? 30 : 64;
  return (
    <svg viewBox="0 0 128 128" className={'horizon-mark ' + className} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <polygon points="64,8 112,36 112,92 64,120 16,92 16,36" strokeWidth="1.1" opacity=".7" />
      {GLYPHS[kind]}
      {kind !== 'apollo' && <circle cx="64" cy={orbY} r="3.4" fill="#fff6d8" stroke="none" className="horizon-mark-orb" />}
      {kind === 'apollo' && <circle cx="64" cy="64" r="4" fill="#fff6d8" stroke="none" className="horizon-mark-orb" />}
    </svg>
  );
}
