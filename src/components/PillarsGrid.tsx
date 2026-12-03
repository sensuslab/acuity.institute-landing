import { ArrowUpRight, Box, Eye, Layers, LockKeyhole, Orbit, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { SectionLabel, Stardust } from './SectionChrome';
import ToolBrandMark from './tools/ToolBrandMark';
import { tools, type ToolId } from './tools/toolDirectory';
import HorizonMark, { type HorizonKind } from './instruments/HorizonMark';
import './instruments/instruments.css';

type NodeId = Exclude<ToolId, 'wisdomvault'>;

/** The five working areas inside Acuity.Codex, shown as satellites of the Codex node. */
const CODEX_FACETS: { title: string; icon: LucideIcon }[] = [
  { title: 'The Archive', icon: Box },
  { title: 'The Lens', icon: Eye },
  { title: 'Context Spheres', icon: Orbit },
  { title: 'myVault', icon: LockKeyhole },
  { title: 'Studio', icon: Layers },
];

const HORIZON: { kind: HorizonKind; name: string; role: string; text: string; href?: string; external?: boolean; cta?: string }[] = [
  { kind: 'wisdomvault', name: 'WisdomVault', role: 'The connection', text: 'The Acuity knowledge library, connected to your own services and applications, with every passage carrying its source.', href: '/tools/wisdomvault', cta: 'About WisdomVault' },
  { kind: 'apollo', name: 'Apollo', role: 'The companion', text: 'A personal agent in development, planned to carry one request across the instruments and to ask before it writes anything anywhere.' },
  { kind: 'one', name: 'Acuity.One', role: 'The membership', text: 'One login for the instruments, gathered around a private, source-linked vault. Invitation requests are open; details are confirmed before launch.', href: 'https://one.acuity.institute/', external: true, cta: 'Visit Acuity.One' },
];

const byId = (id: NodeId) => tools.find(tool => tool.id === id)!;

export default function PillarsGrid() {
  const { ref, isVisible } = useScrollReveal(0.05);
  const fade = (d = 0) => ({
    className: `transition-all duration-700 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`,
    style: { transitionDelay: `${d}ms` },
  });

  return (
    <section id="pillars" aria-labelledby="pillars-title" className="instruments relative py-28 md:py-36 overflow-hidden">
      <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 55% 40% at 50% 42%, rgba(212,168,67,0.13) 0%, transparent 70%), linear-gradient(180deg, #09090f 0%, #0d0b10 50%, #09090f 100%)' }} />
      <div aria-hidden className="absolute top-0 left-1/2 w-[70%] h-[75%] pointer-events-none animate-ray" style={{ background: 'conic-gradient(from 180deg at 50% 0%, transparent 155deg, rgba(232,201,106,0.07) 168deg, transparent 176deg, rgba(232,201,106,0.1) 184deg, transparent 192deg, rgba(232,201,106,0.06) 200deg, transparent 210deg)', filter: 'blur(6px)' }} />
      <Stardust count={36} seed={5} />

      <div ref={ref} className="relative max-w-6xl mx-auto px-6">
        <div className="text-center">
          <div {...fade(0)}><SectionLabel index="02">Acuity Tools · Under development</SectionLabel></div>
          <h2 id="pillars-title" className={`mt-6 font-display font-light text-[46px] md:text-[72px] leading-[1.02] tracking-tight text-starlight ${fade(100).className}`} style={fade(100).style}>
            Instruments <span className="italic text-gradient-gold">of Clarity</span>
          </h2>
          <p className={`mt-6 mx-auto max-w-[62ch] text-[15px] leading-[1.75] text-starlight/60 font-light ${fade(200).className}`} style={fade(200).style}>
            A family of instruments for reading, inquiry and creation, built around the Library.
            Each begins from the sources and keeps them in view. Choose a doorway to learn more
            about what each one does.
          </p>
        </div>

        <div className={`instruments-orbit mt-14 md:mt-16 ${fade(300).className}`} style={fade(300).style}>
          <Connectors />
          <div className="instruments-col">
            <ToolNode id="library" />
            <ToolNode id="search" />
          </div>
          <div className="instruments-centre">
            <Emblem />
          </div>
          <div className="instruments-col">
            <ToolNode id="agent" />
            <ToolNode id="codex" facets />
          </div>
        </div>

        <div className={`mt-20 md:mt-24 ${fade(500).className}`} style={fade(500).style}>
          <div className="instruments-horizon-head">
            <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/40" />
            <h3 className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold/80">On the horizon · Coming soon</h3>
            <span aria-hidden className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/40" />
          </div>
          <ul className="instruments-horizon" role="list">
            {HORIZON.map(item => <li key={item.kind}><HorizonCard {...item} /></li>)}
          </ul>
        </div>

        <div className={`mt-14 text-center ${fade(650).className}`} style={fade(650).style}>
          <Link to="/tools" className="group inline-flex items-center gap-2 px-6 py-3 rounded-full border border-gold/50 text-gold font-mono text-[11px] uppercase tracking-[0.2em] transition-all duration-300 hover:bg-gold/10 hover:border-gold min-h-[44px]">
            Explore all the instruments
            <ArrowUpRight aria-hidden className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function ToolNode({ id, facets = false }: { id: NodeId; facets?: boolean }) {
  const tool = byId(id);
  const label = id === 'library' ? 'the Library' : tool.name;
  return (
    <article className={`instrument-node glow-panel node-${id}`}>
      <div className="instrument-node-head">
        <span className="instrument-mark"><ToolBrandMark kind={id} large /></span>
        <div className="min-w-0">
          <h3 className="instrument-name">
            <Link to={'/tools/' + id} className="instrument-link">{tool.name}</Link>
          </h3>
          <p className="instrument-role">{tool.role}</p>
        </div>
        <span className={`instrument-status ${tool.live ? 'is-live' : ''}`}>{tool.live ? 'Live now' : id === 'agent' ? 'Waitlist open' : 'Coming soon'}</span>
      </div>
      <p className="instrument-text">{tool.description}</p>
      {facets && (
        <div className="codex-satellites">
          <p className="codex-satellites-label">Inside the Codex</p>
          <ul role="list">
            {CODEX_FACETS.map(facet => (
              <li key={facet.title}><facet.icon aria-hidden className="w-3.5 h-3.5" strokeWidth={1.3} />{facet.title}</li>
            ))}
          </ul>
        </div>
      )}
      <span className="instrument-more" aria-hidden="true">Explore {label} <ArrowUpRight className="w-3 h-3" /></span>
    </article>
  );
}

function HorizonCard({ kind, name, role, text, href, external, cta }: (typeof HORIZON)[number]) {
  const body = <>
    <div className="instrument-node-head">
      <span className="instrument-mark"><HorizonMark kind={kind} /></span>
      <div className="min-w-0">
        <h4 className="instrument-name">
          {href
            ? external
              ? <a href={href} target="_blank" rel="noopener noreferrer" className="instrument-link">{name}<span className="sr-only"> (opens in a new tab)</span></a>
              : <Link to={href} className="instrument-link">{name}</Link>
            : name}
        </h4>
        <p className="instrument-role">{role}</p>
      </div>
      <span className="instrument-status">Coming soon</span>
    </div>
    <p className="instrument-text">{text}</p>
    {href ? <span className="instrument-more" aria-hidden="true">{cta} <ArrowUpRight className="w-3 h-3" /></span> : <span className="instrument-more is-quiet">In development</span>}
  </>;
  return <article className={`instrument-node instrument-horizon glow-panel ${href ? '' : 'is-static'}`}>{body}</article>;
}

/** Faint lines from the arch to each instrument (wide screens only). */
function Connectors() {
  return (
    <svg aria-hidden className="instruments-connectors" viewBox="0 0 1000 600" preserveAspectRatio="none" fill="none">
      <defs>
        <linearGradient id="connG" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#d4a843" stopOpacity="0.05" />
          <stop offset="50%" stopColor="#e8c96a" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#d4a843" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      {['M500 300 C420 300, 380 150, 300 150', 'M500 300 C420 300, 380 450, 300 450', 'M500 300 C580 300, 620 150, 700 150', 'M500 300 C580 300, 620 450, 700 450'].map(d => (
        <path key={d} d={d} stroke="url(#connG)" strokeWidth="1" vectorEffect="non-scaling-stroke" className="instruments-connector" />
      ))}
    </svg>
  );
}

/** Glowing gold archway inside a wireframe hexagon, crowned with an orb. */
function Emblem() {
  return (
    <div className="relative mx-auto w-full max-w-[300px] aspect-[4/5]" role="img" aria-label="The Instruments of Clarity emblem: a glowing archway within a hexagon">
      <div aria-hidden className="absolute inset-[10%] rounded-full blur-3xl animate-pulse-glow" style={{ background: 'radial-gradient(circle, rgba(232,201,106,0.35) 0%, rgba(212,168,67,0.12) 45%, transparent 72%)', animationDuration: '6s' }} />
      <svg viewBox="0 0 240 300" className="relative w-full h-full" fill="none">
        <defs>
          <linearGradient id="archG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff6d8" />
            <stop offset="45%" stopColor="#e8c96a" />
            <stop offset="100%" stopColor="#a07d2e" />
          </linearGradient>
          <radialGradient id="doorG" cx="50%" cy="85%" r="70%">
            <stop offset="0%" stopColor="#fff2c4" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#e8c96a" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#d4a843" stopOpacity="0" />
          </radialGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <g stroke="#d4a843" strokeOpacity="0.45" strokeWidth="0.8">
          <polygon points="120,22 205,70 205,190 120,238 35,190 35,70" />
          <polygon points="120,42 188,80 188,182 120,220 52,182 52,80" strokeOpacity="0.3" />
          <line x1="120" y1="22" x2="120" y2="42" /><line x1="205" y1="70" x2="188" y2="80" />
          <line x1="205" y1="190" x2="188" y2="182" /><line x1="120" y1="238" x2="120" y2="220" />
          <line x1="35" y1="190" x2="52" y2="182" /><line x1="35" y1="70" x2="52" y2="80" />
        </g>
        <g stroke="#d4a843" strokeOpacity="0.25" strokeWidth="0.6">
          <line x1="10" y1="262" x2="230" y2="262" />
          <line x1="40" y1="280" x2="200" y2="280" strokeOpacity="0.15" />
          <line x1="120" y1="240" x2="40" y2="300" /><line x1="120" y1="240" x2="200" y2="300" />
          <line x1="120" y1="240" x2="120" y2="300" />
        </g>
        <path d="M92 228 V138 a28 28 0 0 1 56 0 V228 Z" fill="url(#doorG)" />
        <g filter="url(#glow)" strokeLinecap="round">
          <path d="M78 232 V136 a42 42 0 0 1 84 0 V232" stroke="url(#archG)" strokeWidth="5" />
          <path d="M92 230 V138 a28 28 0 0 1 56 0 V230" stroke="url(#archG)" strokeWidth="1.6" strokeOpacity="0.8" />
        </g>
        <circle cx="120" cy="22" r="7" fill="#fff6d8" filter="url(#glow)" />
        <circle cx="120" cy="22" r="14" fill="#e8c96a" fillOpacity="0.18" />
        <ellipse cx="120" cy="236" rx="60" ry="6" fill="#e8c96a" fillOpacity="0.35" filter="url(#glow)" />
      </svg>
    </div>
  );
}
