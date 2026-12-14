import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, Copy,
  Download, Hexagon, Infinity as InfinityIcon, Plug, Sparkles, X,
} from 'lucide-react';
import '../components/library.css';
import './libraryMcp.css';

const endpoint = 'https://library-mcp.acuity.institute/mcp';
const plugin = '/library/mcp/acuity-library-librarian-0.2.1.zip';
const prompt = `Adopt the Acuity Library Librarian skill and install the free, read-only Acuity Library MCP connection in my AI chat app.

1. Check for an existing installation first. If needed, install the Librarian plugin from https://acuity.institute${plugin} and enable its library-librarian skill. If your app only supports standalone skills, import the skills/library-librarian folder and its references from the ZIP instead.

2. Use the plugin’s bundled MCP connection if available. Otherwise add a remote MCP server named acuity-library at ${endpoint} using Streamable HTTP with no authentication or API key. Follow the app’s approval process.

3. Verify the connection by calling get_library_stats through MCP. Report the catalogue release and record count it returns. Tell me separately whether the skill is installed and whether the MCP connection works.

If you cannot complete a step, explain what remains and guide me through it in this app. Use https://acuity.institute/library/mcp/ for setup instructions. Only report success for steps you verified. If skill installation is unavailable, follow the Librarian guidance in this chat and tell me it won’t persist.

Then ask what I’d like to explore. With every extract, show the supplied author and translator credit, the passage location and an explicit link to the Acuity Library card for the original rights and terms. If the author is unknown, say so. Keep your interpretation separate from the source text.`;

const examples = [
  {
    question: 'Why does the Tao Te Ching compare goodness to water?',
    reply: 'In chapter 8, water benefits everything and settles in the low places others avoid. It’s a picture of how to help without competing for recognition.',
    source: 'Tao Te Ching · James Legge, ch. 8',
    edition: 'tao-te-ching-legge',
  },
  {
    question: 'Where does the Dhammapada talk about letting go of anger?',
    reply: 'Start with verses 3–5. The first two describe the same hurt. What changes is whether the person keeps replaying it. Verse 5 asks what could break that cycle.',
    source: 'Dhammapada · F. Max Müller, vv. 3–5',
    edition: 'atlas-buddhist-dhammapada-max-muller-gutenberg',
  },
  {
    question: 'Can I read Epictetus on my e-reader? I’d like a short place to start.',
    reply: 'Look for George Long’s translation of the Discourses. The same volume includes the Encheiridion, a short handbook. You can download the EPUB from the edition page.',
    source: 'The Discourses of Epictetus · George Long',
    edition: 'epictetus-discourses-long-1900',
  },
];

function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (manualCopy) {
      dialog.current?.showModal();
      dialog.current?.querySelector('textarea')?.select();
    }
  }, [manualCopy]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setManualCopy(true);
    }
  }

  return <>
    <button type="button" className={primary ? 'mcp-action' : 'mcp-copy'} onClick={copy}>
      {copied ? <Check size={16} /> : <Copy size={15} />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
    {manualCopy && <dialog className="mcp-dialog" ref={dialog} aria-label={label} onClose={() => setManualCopy(false)}>
      <form method="dialog"><button aria-label="Close"><X size={20} /></button></form>
      <p>Copy the selected text and paste it into your chat app.</p>
      <textarea aria-label={label} readOnly rows={text.length > 200 ? 11 : 3} value={text} onFocus={event => event.target.select()} />
    </dialog>}
  </>;
}

// A compass rose drawn behind the two messages, in the Library's orbital style.
function ReadingOrbit() {
  return <svg className="mcp-orbit" viewBox="-320 -270 640 540" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth=".75">
      {[149, 201, 223, 230].map(r => <circle key={r} r={r} opacity=".32" />)}
      <circle r="212" strokeDasharray="1 6" opacity=".75" />
      <path d="M0 -255V255 M-270 0H270 M0 -230L230 0 0 230 -230 0Z" opacity=".3" />
      <ellipse rx="304" ry="126" transform="rotate(-32)" opacity=".44" />
      <ellipse rx="285" ry="110" transform="rotate(32)" opacity=".23" />
      {Array.from({ length: 72 }, (_, i) => <path key={i} transform={`rotate(${i * 5})`} d={i % 3 ? 'M0 230v5' : 'M0 230v11'} opacity=".44" />)}
    </g>
    <g fill="currentColor">
      {[[0,-230,1.3],[-203,-98,1],[-257,156,.65],[218,92,.8],[270,-158,.58],[0,230,.7],[-105,-169,.4],[176,179,.45]].map(([x,y,s]) =>
        <path key={y} transform={`translate(${x} ${y}) scale(${s})`} d="M0 -15 Q1 -1 11 0 Q1 1 0 15 Q-1 1 -11 0 Q-1 -1 0 -15" />)}
      {Array.from({ length: 100 }, (_, i) => <circle key={i} cx={Math.sin(i * 153) * 300} cy={Math.cos(i * 11) * 240} r={i % 5 ? .8 : 1.4} opacity={i % 4 ? .44 : .8} />)}
    </g>
  </svg>;
}

function Conversation() {
  const [index, setIndex] = useState(0);
  const example = examples[index];
  const move = (step: number) => setIndex(i => (i + step + examples.length) % examples.length);
  return <section className="mcp-demo" aria-label="Example conversations">
    <ReadingOrbit />
    <div className="mcp-messages" aria-live="polite" aria-atomic="true">
      <div className="mcp-question" key={example.question}>
        <span className="mcp-caption">You</span>
        <p>{example.question}</p>
      </div>
      <div className="mcp-answer" key={example.edition}>
        <span className="mcp-caption"><Sparkles size={15} /> AI assistant</span>
        <p>{example.reply}</p>
        <a href={`/library/${example.edition}/`}><BookOpen size={16} />{example.source}<ArrowUpRight size={15} /></a>
      </div>
    </div>
    <div className="mcp-controls">
      <button aria-label="Previous example" onClick={() => move(-1)}><ArrowLeft size={17} /></button>
      <span className="mcp-caption">Example {index + 1} / {examples.length}</span>
      <button aria-label="Next example" onClick={() => move(1)}><ArrowRight size={17} /></button>
      <CopyButton key={index} label="Copy question" text={`Use the Acuity Open Library (https://acuity.institute/library/) to answer this question. ${example.question} Link to the edition you used. If you cannot access it, tell me.`} />
    </div>
  </section>;
}

export default function LibraryMcpPage() {
  // The router can attempt a fragment jump while this lazy route is still loading.
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
  }, []);

  return <div className="library-shell mcp-page">
    <a className="library-skip" href="#setup">Skip to setup</a>
    <header className="library-nav">
      <a className="library-brand" href="https://acuity.institute/"><Hexagon size={22} strokeWidth={1.2} /><span>ACUITY <small>INSTITUTE</small></span></a>
      <nav aria-label="Library navigation">
        <a href="#setup">MCP setup</a>
        <a href="#chatgpt">ChatGPT plugin</a>
        <Link className="library-home" to="/library/"><ArrowLeft size={15} /> Back to Library</Link>
      </nav>
    </header>
    <main id="main" tabIndex={-1}>
      <section className="mcp-hero">
        <div className="mcp-intro">
          <div className="library-eyebrow">ACUITY OPEN LIBRARY <span /> MCP</div>
          <h1>The Library,<br /><em>in your AI chat.</em></h1>
          <p>Ask about a passage, compare translations or find your next book. Follow the links back to the editions behind each answer.</p>
          <div className="mcp-actions">
            <CopyButton text={prompt} label="Copy prompt" primary />
            <a href="#setup">Set up your chat <ArrowDown size={16} /></a>
          </div>
          <div className="mcp-promise"><InfinityIcon size={20} /> <strong>Free, always.</strong> No Acuity account needed.</div>
        </div>
        <Conversation />
      </section>

      <section className="mcp-setup" id="setup" aria-labelledby="setup-heading">
        <div className="library-eyebrow">GET STARTED <span /></div>
        <h2 id="setup-heading">Bring the Library into your chat.</h2>
        <p>Paste the prompt into your AI chat to ask it to install the Librarian skill, connect to the Library and test the connection. If your app requires manual setup, follow the steps below.</p>
        <details className="mcp-preview">
          <summary>View the prompt</summary>
          <p>{prompt}</p>
          <CopyButton text={prompt} label="Copy prompt" />
        </details>
        <div className="mcp-options">
          <article id="server">
            <div className="mcp-caption"><Plug size={19} /> MCP-compatible apps</div>
            <h3>Connect the server</h3>
            <p>The Model Context Protocol (MCP) lets your chat search the Library and read available passages directly.</p>
            <div className="mcp-url"><code>{endpoint}</code><CopyButton text={endpoint} label="Copy URL" /></div>
            <ol>
              <li>In your chat app’s tool or connector settings, add a <strong>remote MCP server</strong> named <strong>Acuity Library</strong>.</li>
              <li>Paste the server URL. If asked, choose <strong>Streamable HTTP</strong> and set authentication to <strong>None</strong>.</li>
              <li>Save, enable the Library in a new chat and paste one of the example questions above.</li>
            </ol>
            <div className="mcp-guides">
              <details>
                <summary>Where do I add it in ChatGPT?</summary>
                <p>On ChatGPT web, eligible workspaces can use <strong>Plugins → + → Add custom MCP server</strong>. Enter the name and URL, choose no authentication and review the warning. If you agree, select <strong>Create as a plugin</strong> and check the tools. <a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">ChatGPT setup <ArrowUpRight size={13} /></a></p>
              </details>
              <details>
                <summary>Where do I add it in Claude?</summary>
                <p>Open <strong>Customize → Connectors → + Add → Add custom connector</strong>. Paste the URL, continue and check that the sign-in method is <strong>No sign-in</strong>. Managed workspaces may need an administrator. <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">Claude setup <ArrowUpRight size={13} /></a></p>
              </details>
            </div>
          </article>
          <article id="chatgpt">
            <div className="mcp-caption"><Sparkles size={19} /> ChatGPT plugin</div>
            <h3>Acuity Library Librarian</h3>
            <p>Get the connection and a reading guide in one ZIP. The Librarian helps you choose editions, build reading lists and check sources.</p>
            <div className="mcp-download">
              <a className="mcp-action" href={plugin} download><Download size={17} /> Download plugin</a>
              <span>ZIP · v0.2.1</span>
            </div>
            <ol>
              <li>Keep the ZIP intact. If you’re an admin with upload access, open <strong>Admin console</strong> on ChatGPT web. Select your workspace, then <strong>Plugins</strong>.</li>
              <li>Choose <strong>Add → Upload plugin</strong>, select the ZIP and review the connection. Enable it for your workspace.</li>
              <li>Open <strong>Plugins</strong>, install Acuity Library Librarian and select it with <strong>@</strong> in a new chat.</li>
            </ol>
            <p className="mcp-note">Developer verification is pending before marketplace submission. If upload is unavailable, use the prompt above or ask your admin. <a href="https://help.openai.com/en/articles/20001256-plugins-in-chatgpt">ChatGPT help <ArrowUpRight size={13} /></a></p>
          </article>
        </div>
      </section>

      <footer className="mcp-footer">
        <div><InfinityIcon size={26} /> Free, always.</div>
        <p>The Library connection and plugin are free, with no subscription. Each extract includes a credit and a Library card link for rights review. Your AI provider’s plan and workspace rules still apply. Access is read-only. Your chat sends search terms to the Library, so keep personal details out of queries. Some editions offer catalogue details and downloads only. <a href="https://library-mcp.acuity.institute/privacy">MCP privacy <ArrowUpRight size={13} /></a></p>
      </footer>
    </main>
  </div>;
}
