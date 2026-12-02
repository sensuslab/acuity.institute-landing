import { useEffect, useState } from 'react';
import { ArrowUpRight, Rss } from 'lucide-react';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { SectionLabel } from './SectionChrome';
import './latestUpdates.css';

export type UpdateCard = {
  title: string;
  url: string;
  excerpt: string;
  image: string | null;
  imageAlt: string;
  tag: string | null;
  publishedAt: string | null;
  readingTime: number | null;
};

type State = { status: 'loading' } | { status: 'ready'; posts: UpdateCard[] } | { status: 'empty' };

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });

/** Live "Updates" from the Ghost blog at /blog, via the server's cached /api/blog/latest. */
export default function LatestUpdates() {
  const { ref, isVisible } = useScrollReveal(0.1);
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/blog/latest', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(response => (response.ok ? response.json() : { posts: [] }))
      .then((body: { posts?: UpdateCard[] }) => {
        const posts = Array.isArray(body.posts) ? body.posts.filter(post => post && post.title && post.url).slice(0, 3) : [];
        setState(posts.length ? { status: 'ready', posts } : { status: 'empty' });
      })
      .catch(error => { if ((error as Error).name !== 'AbortError') setState({ status: 'empty' }); });
    return () => controller.abort();
  }, []);

  // No posts (or no blog yet): leave nothing behind rather than an empty frame.
  if (state.status === 'empty') return null;

  const fade = (d = 0) => ({
    className: `transition-all duration-700 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`,
    style: { transitionDelay: `${d}ms` },
  });

  return (
    <section id="updates" aria-labelledby="updates-title" aria-busy={state.status === 'loading'} className="relative py-24 md:py-32 px-6 overflow-hidden">
      <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 45% 35% at 15% 20%, rgba(124,92,224,0.10) 0%, transparent 70%), radial-gradient(ellipse 50% 40% at 85% 85%, rgba(212,168,67,0.08) 0%, transparent 70%), #09090f' }} />
      <div ref={ref} className="relative max-w-6xl mx-auto">
        <div className="updates-head">
          <div>
            <div {...fade(0)}><SectionLabel index="04">Updates from the Institute</SectionLabel></div>
            <h2 id="updates-title" className={`mt-4 font-display font-light text-[40px] md:text-[56px] leading-[1.04] tracking-tight text-starlight ${fade(100).className}`} style={fade(100).style}>
              News, notes <span className="italic text-gradient-gold">&amp; new work</span>
            </h2>
          </div>
          <div className={`updates-head-links ${fade(200).className}`} style={fade(200).style}>
            <a href="/blog/" className="group inline-flex items-center gap-2 px-6 py-3 rounded-full border border-gold/50 text-gold font-mono text-[11px] uppercase tracking-[0.2em] transition-all duration-300 hover:bg-gold/10 hover:border-gold min-h-[44px]">
              Read all updates <ArrowUpRight aria-hidden className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
            <a href="/blog/rss/" className="inline-flex items-center gap-2 min-h-[44px] font-mono text-[10px] uppercase tracking-[0.2em] text-starlight/60 hover:text-gold transition-colors">
              <Rss aria-hidden className="w-3.5 h-3.5" strokeWidth={1.4} /> RSS
            </a>
          </div>
        </div>

        <ol className="updates-grid" role="list">
          {state.status === 'loading'
            ? [0, 1, 2].map(i => <li key={i} className="update-card is-skeleton" aria-hidden="true"><div className="update-media" /><div className="update-body"><span /><span /><span /></div></li>)
            : state.posts.map((post, i) => <li key={post.url} className={fade(250 + i * 120).className} style={fade(250 + i * 120).style}><UpdateItem post={post} lead={i === 0} /></li>)}
        </ol>
      </div>
    </section>
  );
}

function UpdateItem({ post, lead }: { post: UpdateCard; lead: boolean }) {
  const date = post.publishedAt ? new Date(post.publishedAt) : null;
  return (
    <article className={`update-card glow-panel ${lead ? 'is-lead' : ''}`}>
      <div className="update-media">
        {post.image
          ? <img src={post.image} alt={post.imageAlt || ''} loading="lazy" decoding="async" width={800} height={500} />
          : <svg aria-hidden viewBox="0 0 240 150" fill="none"><g stroke="#d4a843" strokeOpacity=".5" strokeWidth=".8"><polygon points="120,18 168,45 168,101 120,128 72,101 72,45" /><path d="M104 118 V76 a16 16 0 0 1 32 0 V118" strokeOpacity=".9" strokeWidth="1.6" /></g><circle cx="120" cy="18" r="3.5" fill="#fff6d8" /></svg>}
      </div>
      <div className="update-body">
        <p className="update-meta">
          {post.tag && <span className="update-tag">{post.tag}</span>}
          {date && !Number.isNaN(date.valueOf()) && <time dateTime={post.publishedAt!}>{dateFormat.format(date)}</time>}
          {post.readingTime ? <span>{post.readingTime} min read</span> : null}
        </p>
        <h3 className="update-title"><a href={post.url} className="update-link">{post.title}</a></h3>
        {post.excerpt && <p className="update-excerpt">{post.excerpt}</p>}
        <span aria-hidden className="update-more">Read the update <ArrowUpRight className="w-3 h-3" /></span>
      </div>
    </article>
  );
}
