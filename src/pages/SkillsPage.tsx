import PhoneMockup from '../components/PhoneMockup';
import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowUp,
  Menu,
  SquarePen,
  LockKeyhole,
  ArrowRight,
  ArrowUpRight,
  Hexagon,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import CopyButton from '../components/PromptCopyButton';
import AcuityAuthButton from '../components/AcuityAuthButton';
import { extensions, marketplacePrompt, needsAuth, setupPrompt, type Extension } from '../data/extensions';
import '../components/library.css';
import './libraryMcp.css';
import './skills.css';

function CelestialBook() {
  const id = useId();
  return (
    <svg className="skills-art" viewBox="-300 -180 600 360" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={id + '-halo'}>
          <stop stopColor="#ffdb8a" stopOpacity=".33" />
          <stop offset="1" stopColor="#ad7231" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + '-paper'} x2="0" y2="1">
          <stop stopColor="#866039" />
          <stop offset="1" stopColor="#171421" />
        </linearGradient>
        <path id={id + '-spark'} d="M0-12 Q1-1 9 0 Q1 1 0 12 Q-1 1-9 0 Q-1-1 0-12" fill="#ffe0a2" />
      </defs>
      <circle r="159" fill={`url(#${id}-halo)`} />
      {Array.from({ length: 175 }, (_, i) => (
        <circle
          key={i}
          cx={((i * 347) % 558) - 279}
          cy={((i * i * 37 + i * 13) % 310) - 155}
          r={(i % 4) * 0.3 + 0.25}
          fill="#fff1ce"
          opacity={0.25 + (i % 7) * 0.1}
        />
      ))}
      <g stroke="#dfb776" strokeWidth=".75">
        {[91, 128, 139, 160].map((r) => (
          <circle key={r} r={r} opacity=".42" strokeDasharray={r === 139 ? '1 4' : undefined} />
        ))}
        <ellipse rx="254" ry="81" transform="rotate(-21)" opacity=".67" />
        <ellipse rx="221" ry="92" transform="rotate(24)" opacity=".4" />
        <path d="M0-174V142M-181 0H181M-110-110L110 110M-110 110L110-110" opacity=".35" />
        <circle cy="-128" r="6" fill="#e2bc77" />
        <circle cx="-160" r="5" fill="#17131a" />
        <circle cx="160" r="9" fill="#17131a" />
        <g transform="translate(0 -32)" stroke="#ffda92">
          {Array.from({ length: 64 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${(i * 360) / 64})`}
              d={`M0-30V-${i % 4 === 0 ? 68 : i % 2 ? 40 : 52}`}
            />
          ))}
          <circle r="24" />
          <circle r="19" fill={`url(#${id}-halo)`} />
          <use href={`#${id}-spark`} transform="scale(1.6)" />
        </g>
        {[1, -1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`} stroke="#f7d494" strokeWidth="1.25">
            <path d="M0 91Q32 73 111 68L88 10Q42 7 0 38Z" fill="#17141c" />
            {[0, 1, 2, 3].map((n) => (
              <path
                key={n}
                d={`M0 86 Q34 ${67 - n * 9} ${105 - n * 6} ${64 - n * 4} L${85 - n * 5} ${6 - n * 4} Q28 ${3 - n * 4} 0 38Z`}
                fill={n === 3 ? `url(#${id}-paper)` : '#211c20'}
              />
            ))}
            {[0, 1, 2, 3, 4].map((n) => (
              <path
                key={n}
                d={`M10 ${37 + n * 8}Q32 ${14 + n * 8} ${63 + n * 3} ${9 + n * 8}`}
                opacity=".55"
                strokeWidth=".8"
              />
            ))}
          </g>
        ))}
      </g>
      <use href={`#${id}-spark`} x="-112" y="-82" />
      <use href={`#${id}-spark`} x="114" y="82" />
      <use href={`#${id}-spark`} x="205" y="-116" />
      <use href={`#${id}-spark`} y="128" />
    </svg>
  );
}

const authFilter = 'Acuity.Auth Required';
function Access({ item }: { item: Extension }) {
  return (
    <div className="extension-access">
      {needsAuth(item) && (
        <span>
          <LockKeyhole size={14} />
          {authFilter}
        </span>
      )}
      {item.access}
    </div>
  );
}

function ChatArt({ item }: { item: Extension }) {
  const id = item.skill?.id ?? 'one';
  const artId = useId();
  const Icon = item.icon;
  return (
    <svg className="chat-art" viewBox="0 0 320 166" aria-hidden="true">
      <defs>
        <radialGradient id={artId + '-light'}>
          <stop stopColor={item.color} stopOpacity=".52" />
          <stop offset="1" stopColor={item.color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="166" fill="#10111f" />
      <ellipse cx="160" cy="94" rx="195" ry="148" fill={`url(#${artId}-light)`} />
      {Array.from({ length: 60 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 73) % 320}
          cy={(i * i * 13) % 110}
          r={(i % 3) * 0.45 + 0.3}
          fill="#fff8dc"
          opacity=".65"
        />
      ))}
      <g stroke={item.color} fill="none" opacity=".65">
        <circle cx="160" cy="76" r="52" />
        <circle cx="160" cy="76" r="59" strokeDasharray="1 5" />
        <ellipse cx="160" cy="76" rx="108" ry="35" transform="rotate(-16 160 76)" />
      </g>
      {id === 'myaeon' ? (
        <g transform="rotate(-24 160 80)">
          <defs>
            <linearGradient id={artId + '-saturn'} x2=".9" y2=".4">
              <stop stopColor="#fff1ce" />
              <stop offset=".5" stopColor="#caa5de" />
              <stop offset="1" stopColor="#302655" />
            </linearGradient>
          </defs>
          <ellipse
            cx="160"
            cy="80"
            rx="128"
            ry="20"
            fill="none"
            stroke="#ffdfb9"
            strokeWidth="7"
            opacity=".65"
          />
          <circle cx="160" cy="80" r="56" fill={`url(#${artId}-saturn)`} />
          <path d="M32 80a128 20 0 0 0 256 0" fill="none" stroke="#ffdfb9" strokeWidth="7" />
          <path d="M22 80a138 26 0 0 0 276 0" fill="none" stroke="#fff2ed" strokeWidth="2" />
          <circle cx="78" cy="34" r="10" fill={`url(#${artId}-saturn)`} />
        </g>
      ) : id === 'library-librarian' ? (
        <svg width="320" height="166" viewBox="50 0 220 166">
          <CelestialBook />
        </svg>
      ) : (
        <>
          <circle cx="160" cy="79" r="50" fill="#ffe4b6" opacity=".92" />
          {id === 'acuity-sacred-texts' && (
            <g fill="#292037">
              <path d="M84 73L160 35 236 73ZM93 77H227V84H93ZM93 123H227V129H93Z" />
              {[100, 122, 144, 166, 188, 210].map((x) => (
                <rect key={x} x={x} y="83" width="10" height="42" />
              ))}
            </g>
          )}
          {id === 'discovery' && (
            <path d="M0 130L82 88 108 103 152 51 223 120 268 95 320 130Z" fill="#33545e" />
          )}
          {id === 'discovery' && <path d="M110 101L152 51 192 90 159 77 149 87 144 75Z" fill="#e7ece0" />}
          {id === 'lumennous' && (
            <g transform="translate(160 114)" fill="#864764" stroke="#fecece">
              {[-68, -44, -22, 0, 22, 44, 68].map((deg) => (
                <path key={deg} transform={`rotate(${deg})`} d="M0 0Q-25-30 0-64Q25-30 0 0" />
              ))}
            </g>
          )}
          {id === 'one' && <Icon x={134} y={50} size={52} strokeWidth={1.1} color="#332338" />}
          {id === 'lumenharmony' ? (
            Array.from({ length: 64 }, (_, i) => (
              <rect
                key={i}
                x={i * 5}
                y={138 - Math.abs(Math.cos(i * 0.32) * 19)}
                width="2"
                height={Math.abs(Math.cos(i * 0.32) * 38) + 2}
                fill={item.color}
              />
            ))
          ) : (
            <>
              <path d="M0 65L48 98 74 81 136 127 206 110 271 70 320 102V166H0" fill="#242036" opacity=".8" />
              <path d="M0 88Q90 150 165 132T320 98V166H0" fill="#151526" />
              <path d="M0 132Q150 174 320 122V166H0" fill="#0e0f18" />
              <path d="M101 141H216M121 146H195M153 151H182" stroke={item.color} opacity=".6" />
            </>
          )}
        </>
      )}
    </svg>
  );
}

const availableExtensions = extensions.filter((item) => item.skill);
const lastSpotlightKey = 'acuity.skills.last-spotlight';

function HeroSpotlight() {
  const [item, setItem] = useState(availableExtensions[0]);
  const selectedForVisit = useRef(false);

  useEffect(() => {
    function rotateSpotlight() {
      try {
        const lastName = window.localStorage.getItem(lastSpotlightKey);
        const previousIndex = availableExtensions.findIndex((extension) => extension.name === lastName);
        const next = availableExtensions[(previousIndex + 1) % availableExtensions.length];
        window.localStorage.setItem(lastSpotlightKey, next.name);
        setItem(next);
      } catch {
        setItem(availableExtensions[Math.floor(Math.random() * availableExtensions.length)]);
      }
    }

    // React Strict Mode may rerun this effect during the same visit.
    if (!selectedForVisit.current) {
      selectedForVisit.current = true;
      rotateSpotlight();
    }

    function resumeVisit(event: PageTransitionEvent) {
      if (event.persisted) rotateSpotlight();
    }

    window.addEventListener('pageshow', resumeVisit);
    return () => window.removeEventListener('pageshow', resumeVisit);
  }, []);

  const [question, reply] = item.examples[0];
  return (
    <aside
      className="hero-spotlight"
      aria-label="Featured extension"
      style={{ '--accent': item.color } as React.CSSProperties}
    >
      <div className="hero-spotlight-art">
        <ChatArt item={item} />
      </div>
      <div className="hero-spotlight-content">
        <div className="hero-spotlight-heading">
          <item.icon size={25} strokeWidth={1.35} aria-hidden="true" />
          <div>
            <div className="hero-spotlight-label">Example conversation</div>
            <h2>{item.name}</h2>
          </div>
        </div>
        <div className="hero-spotlight-chat">
          <p className="hero-question">{question}</p>
          <p className="hero-reply">{reply}</p>
        </div>
        <CopyButton key={item.name} label="Copy example question" text={question} />
      </div>
    </aside>
  );
}

function Card({ item }: { item: Extension }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [question, reply] = item.examples[index];
  const live = !!item.skill;
  return (
    <article className="skill-card" style={{ '--accent': item.color } as React.CSSProperties}>
      <div className="skill-label">
        <item.icon size={32} strokeWidth={1.25} />
        {item.category}
      </div>
      <h2>{item.name}</h2>
      <p>{item.description}</p>
      <Access item={item} />
      <div className="skill-buttons">
        {live && <CopyButton primary label="Copy prompt" text={setupPrompt(item, question)} />}
        <button
          onClick={() => {
            dialog.current?.showModal();
            dialog.current?.scrollTo(0, 0);
          }}
        >
          {live ? 'Details' : 'Preview'} <ArrowRight size={15} />
        </button>
      </div>
      <dialog className="skill-details" ref={dialog} aria-label={item.name}>
        <form method="dialog">
          <button aria-label="Close">
            <X size={20} />
          </button>
        </form>
        <div className="skill-story">
          <div className="skill-story-copy">
            <div className="library-eyebrow">{live ? 'EXAMPLE CONVERSATION' : 'COMING SOON · CONCEPT'}</div>
            <h2>{item.name}</h2>
            <p>{item.skill?.purpose ?? item.description}</p>
            {item.skill && (
              <button
                className="feature-jump"
                onClick={() =>
                  dialog.current?.querySelector('.skill-features')?.scrollIntoView({ block: 'start' })
                }
              >
                Explore what it can do ↓
              </button>
            )}
            <Access item={item} />
            <h3>Choose a question</h3>
            <div className="sample-list">
              {item.examples.map(([q], i) => (
                <button
                  key={q}
                  aria-pressed={index === i}
                  onClick={() => {
                    setIndex(i);
                    if (window.matchMedia('(max-width: 820px)').matches)
                      dialog.current?.querySelector('.chat-stage')?.scrollIntoView({ block: 'nearest' });
                  }}
                >
                  {q}
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          </div>
          <div className="chat-stage">
            <div className="chat-float" aria-hidden="true" key={question}>
              {question}
            </div>
            <PhoneMockup statusBar="#191a20">
              <div className="chat-content">
                <div className="chat-title">
                  <Menu size={15} />
                  ChatGPT <SquarePen size={15} />
                </div>

                <ChatArt item={item} />
                <div className="chat-reply" aria-live="polite">
                  {reply}
                </div>
                <div className="chat-input" aria-hidden="true">
                  Message <ArrowUp size={15} />
                </div>
              </div>
            </PhoneMockup>
            <div className="chat-caption">Illustrative chat · Sample answer</div>
          </div>
          <div className="story-actions" key={question}>
            {item.skill && (
              <>
                <CopyButton primary label="Copy prompt" text={setupPrompt(item, question)} />
                <CopyButton label="Copy question" text={question} />
                <a href={'/skills/docs/#' + item.skill.id}>
                  Installation guide <ArrowRight size={14} />
                </a>
              </>
            )}
          </div>
        </div>
        {item.skill && (
          <section className="skill-features">
            <div className="library-eyebrow">{item.name}</div>
            <h3>What you can do</h3>
            <dl>
              {item.skill.features.map(([title, detail]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{detail}</dd>
                </div>
              ))}
            </dl>
            <h3>Before you start</h3>
            <p>{item.skill.limits}</p>
            <button className="feature-jump" onClick={() => dialog.current?.scrollTo(0, 0)}>
              Back to examples ↑
            </button>
          </section>
        )}
      </dialog>
    </article>
  );
}

const filters = ['All', 'Study', 'Practice', authFilter, 'Coming soon'];
export default function SkillsPage() {
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const results = extensions.filter(
    (item) =>
      (filter === 'All' || filter === item.category || (filter === authFilter && needsAuth(item))) &&
      [
        item.name,
        item.description,
        item.access,
        ...item.examples.flat(),
        item.skill?.purpose,
        ...(item.skill?.features.flat() ?? []),
        needsAuth(item) ? authFilter : '',
        item.category,
        item.skill?.servers.length ? 'MCP' : '',
        item.skill ? 'plugin skill' : '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="library-shell mcp-page skills">
      <a className="library-skip" href="#browse">
        Skip to extensions
      </a>
      <header className="library-nav skills-nav">
        <div className="skills-nav-start">
          <AcuityAuthButton />
          <Link className="library-brand" to="/">
            <Hexagon size={22} strokeWidth={1.2} />
            <span>
              ACUITY <small>INSTITUTE</small>
            </span>
          </Link>
        </div>
        <nav aria-label="Extensions navigation">
          <Link to="/skills/docs/">Installation guide</Link>
          <Link className="library-home" to="/library/">
            Open Library <ArrowUpRight size={15} />
          </Link>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <section className="skills-hero">
          <div>
            <div className="library-eyebrow">
              ACUITY INSTITUTE <span /> AI EXTENSIONS
            </div>
            <h1>
              Bring Acuity into
              <br />
              <em>your AI chat.</em>
            </h1>
            <p>
              Explore a sacred text, plan your reading or find a moment of quiet. Add the Acuity marketplace
              to browse its plugins in your AI app.
            </p>
            <div className="skills-hero-actions">
              <CopyButton primary label="Copy marketplace setup prompt" text={marketplacePrompt} />
              <a href="#browse">
                Browse extensions <ArrowRight size={15} />
              </a>
            </div>
            <p className="skills-hero-note">Paste the prompt into your AI assistant to add or browse the collection.</p>
          </div>
          <HeroSpotlight />
        </section>
        <section id="browse" aria-label="Browse extensions">
          <div className="skill-toolbar">
            <div role="group" aria-label="Filter extensions">
              {filters.map((f) => (
                <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === authFilter && <LockKeyhole size={14} />} {f}
                </button>
              ))}
            </div>
            <label>
              <Search size={17} />
              <input
                type="search"
                placeholder="Search extensions"
                aria-label="Search extensions"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <span className="sr-only" role="status">
            {results.length} extensions
          </span>
          <div className="skill-grid">
            {results.map((item) => (
              <Card key={item.name} item={item} />
            ))}
          </div>
          {!results.length && (
            <div className="skills-empty">
              <p>No extensions match your search and filter.</p>
              <button
                onClick={() => {
                  setFilter('All');
                  setQuery('');
                }}
              >
                Show all extensions
              </button>
            </div>
          )}
        </section>
        <section id="help">
          <h2>How it works</h2>
          <ol>
            <li>
              <h3>1. Find an idea</h3>
              <p>
                Open Details and choose a question. The phone shows an example of how the conversation might
                unfold.
              </p>
            </li>
            <li>
              <h3>2. Start a chat</h3>
              <p>
                Paste the copied prompt into your AI assistant. It asks to install the skill or use it in this
                chat if installation isn’t available. Already installed? Use Copy question instead.
              </p>
            </li>
            <li>
              <h3>3. Make it yours</h3>
              <p>
                Change the question to suit your interests. Ask for a shorter reading, a different translation
                or a few minutes of quiet.
              </p>
            </li>
          </ol>
          <Link to="/skills/docs/">
            Installation guide <ArrowRight size={15} />
          </Link>
        </section>
      </main>
    </div>
  );
}
