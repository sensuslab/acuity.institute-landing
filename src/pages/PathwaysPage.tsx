import type { ReactNode } from 'react';
import { ArrowDown, ArrowDownRight, ArrowUpRight, BookOpen, Check, ChevronDown, Hexagon, MoonStar, Waves } from 'lucide-react';

const navigation = [
  ['What arrives', '#what-arrives'],
  ['Preferences', '#preferences'],
  ['Tiers', '#tiers'],
  ['Questions', '#questions'],
];

const threads = [
  {
    icon: BookOpen,
    source: 'Acuity Library',
    title: 'A text worth sitting with.',
    description: 'Traceable passages from sacred texts, philosophy and esoteric works, selected for your interests and linked back to the full source.',
  },
  {
    icon: MoonStar,
    source: 'myAeon',
    title: 'Context for the moment.',
    description: 'A reflective reading of planetary and lunar cycles, shared collectively, through your Sun sign, or through personal transits.',
  },
  {
    icon: Waves,
    source: 'LumenNous & LumenHarmony',
    title: 'From reading to stillness.',
    description: 'A prayer, listening session or guided meditation to carry the letter’s themes into practice.',
  },
];

type PreferenceOption = [label: string, help?: string];

const cadences: PreferenceOption[] = [
  ['Daily', 'A two-minute morning anchor'],
  ['Weekly', 'A considered five-minute letter'],
  ['Monthly', 'A slower ten-minute reading'],
];

const lenses: PreferenceOption[] = [
  ['Contemplative & Mystic'],
  ['Sacred Texts & Scripture'],
  ['Philosophy & Stoic Inquiry'],
  ['Hermetic & Symbolic'],
  ['Broad Wisdom'],
];

const styles: PreferenceOption[] = [
  ['Concise Brief', 'The heart of the passage'],
  ['Reflective Essay', 'Context and connections'],
  ['Contemplative Prompt', 'Reading with a practice cue'],
];

const skies: PreferenceOption[] = [
  ['Collective Sky', 'A shared reading of the moment'],
  ['By Sun Sign', 'Context through one of the twelve signs'],
  ['Personal Natal Transits', 'With Personalised Weekly'],
];

const questions = [
  ['How is Pathways different from Acuity News?', 'Acuity News is the home for Institute announcements, essays and releases. Pathways is a planned subscription of recurring wisdom letters, shaped by how you choose to read.'],
  ['Where do the texts and readings come from?', 'Passages come from the Acuity Library and point back to their source. myAeon supplies celestial context, while LumenNous and LumenHarmony inform the suggested practices.'],
  ['Can I change the topics or frequency?', 'Preference controls are planned so you can change the cadence, tradition lens or style as your interests evolve.'],
  ['How will billing and cancellation work?', 'Pathways is planned as a small monthly subscription. Pricing and billing details will be shared when subscriptions open.'],
  ['Will I need an Acuity.One account?', 'Curated Pathways is designed around an email address and your reading preferences. Account options for deeper personalisation are still being developed.'],
];

function PathwaysBrand() {
  return (
    <a className="pathways-brand" href="/" aria-label="Acuity Institute home">
      <Hexagon aria-hidden="true" size={23} strokeWidth={1.15} />
      <span>ACUITY<span>.INSTITUTE</span></span>
    </a>
  );
}

function SectionHeading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p className="pathways-kicker">{label}</p>
      <h2>{children}</h2>
    </>
  );
}

function PreferenceGroup({ legend, name, options, initial, children }: {
  legend: string;
  name: string;
  options: PreferenceOption[];
  initial: string;
  children?: ReactNode;
}) {
  return (
    <fieldset className="pathways-preference-group">
      <legend>{legend}</legend>
      <div className="pathways-options">
        {options.map(([label, help]) => (
          <label key={label}>
            <input type="radio" name={name} value={label} defaultChecked={label === initial} />
            <span>{label}{help && <small>{help}</small>}</span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}

export default function PathwaysPage() {
  return (
    <div className="pathways">
      <a className="pathways-skip" href="#main">Skip to content</a>
      <header className="pathways-header">
        <div className="pathways-wrap pathways-header-inner">
          <PathwaysBrand />
          <nav aria-label="Pathways navigation" className="pathways-nav">
            {navigation.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
            <a href="/library/">The Library <ArrowUpRight aria-hidden="true" size={13} /></a>
          </nav>
          <a className="pathways-nav-action" href="#preferences">Choose your pathway <ArrowUpRight aria-hidden="true" size={15} /></a>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="pathways-hero" aria-labelledby="pathways-title">
          <div className="pathways-wrap pathways-hero-inner">
            <div className="pathways-hero-copy">
              <p className="pathways-kicker"><span aria-hidden="true">✦</span> Acuity Pathways</p>
              <h1 id="pathways-title">Wisdom, shaped<br className="pathways-desktop-break" /> around <em>your inquiry.</em></h1>
              <p className="pathways-hero-lead">Daily, weekly or monthly letters from the Acuity Library, the turning sky of myAeon and the contemplative practices of LumenNous. Choose what you read, how it sounds and when it arrives.</p>
              <div className="pathways-actions">
                <a className="pathways-button" href="#preferences">Choose your pathway <ArrowUpRight aria-hidden="true" size={17} /></a>
                <a className="pathways-text-link" href="#sample-edition">Read a sample edition <ArrowDown aria-hidden="true" size={16} /></a>
              </div>
              <p className="pathways-hero-note">A small monthly subscription, currently in development.</p>
            </div>
            <a className="pathways-hero-edition" href="#sample-edition">
              <span><small>From the sample edition</small><strong>Stillness before motion</strong></span>
              <ArrowDownRight aria-hidden="true" size={20} strokeWidth={1.35} />
            </a>
          </div>
        </section>

        <section className="pathways-wrap pathways-section pathways-purpose">
          <div>
            <SectionHeading label="The purpose">A practice you can return to.</SectionHeading>
          </div>
          <p className="pathways-lead">A considered letter can make room for a question that has been on your mind. Pathways brings reading, reflection and practice into a rhythm you choose, with links that let you follow each idea back to its source.</p>
        </section>

        <section id="what-arrives" className="pathways-wrap pathways-section">
          <div className="pathways-section-heading">
            <SectionHeading label="What arrives">Three threads, one letter.</SectionHeading>
          </div>
          <div className="pathways-threads">
            {threads.map(({ icon: Icon, source, title, description }) => (
              <article className="pathways-thread" key={source}>
                <span className="pathways-thread-icon"><Icon size={22} strokeWidth={1.35} aria-hidden="true" /></span>
                <p className="pathways-kicker">{source}</p>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="sample-edition" className="pathways-sample">
          <div className="pathways-wrap pathways-sample-inner">
            <div className="pathways-sample-intro">
              <SectionHeading label="A sample edition">Stillness<br />before motion.</SectionHeading>
              <p className="pathways-lead">A weekly letter in the reflective style, through a contemplative and Stoic lens.</p>
              <p className="pathways-sample-mark" aria-hidden="true">✦</p>
            </div>
            <article className="pathways-letter" aria-label="Sample Acuity Pathways letter">
              <header>
                <p className="pathways-kicker">Acuity Pathways</p>
                <p className="pathways-letter-title">Stillness before motion</p>
                <p>Illustrative weekly edition</p>
              </header>
              <div className="pathways-letter-part">
                <h3>The passage</h3>
                <blockquote cite="https://acuity.institute/library/meditations/">“A man cannot any whither retire better than to his own soul”</blockquote>
                <p className="pathways-letter-credit">Marcus Aurelius, <cite>Meditations</cite>, Book IV, §3. Translated by Meric Casaubon.</p>
                <a href="/library/meditations/">Read in the Acuity Library <ArrowUpRight aria-hidden="true" size={14} /></a>
              </div>
              <div className="pathways-letter-part">
                <h3>The sky <span>· myAeon</span></h3>
                <p>Imagine a waning Moon at the end of a busy week. Use its diminishing light as a prompt to ask which commitment can wait until tomorrow.</p>
                <a href="https://myaeon.acuity.institute/">Explore the sky in myAeon <ArrowUpRight aria-hidden="true" size={14} /></a>
              </div>
              <div className="pathways-letter-part">
                <h3>The synthesis</h3>
                <p>Marcus describes an inward retreat that can be made amid ordinary duties. Try it before answering a difficult message. A moment of quiet may make the next sentence easier to choose.</p>
              </div>
              <div className="pathways-letter-part">
                <h3>The practice <span>· seven minutes</span></h3>
                <p>Sit comfortably and let your breath settle at its own pace. When your attention wanders, return to the feeling of your feet on the ground.</p>
                <a href="https://lumennous.acuity.institute/">Explore practices in LumenNous <ArrowUpRight aria-hidden="true" size={14} /></a>
              </div>
            </article>
          </div>
        </section>

        <section id="preferences" className="pathways-wrap pathways-section">
          <div className="pathways-section-heading">
            <SectionHeading label="Your preferences">Choose your rhythm, lens and voice.</SectionHeading>
            <p className="pathways-lead" id="pathways-preview-note">Try the options below. Your choices stay on this page.</p>
          </div>
          <div className="pathways-preferences" role="group" aria-labelledby="pathways-preview-note">
            <PreferenceGroup legend="Cadence" name="pathways-cadence" options={cadences} initial="Weekly" />
            <PreferenceGroup legend="Tradition & topic" name="pathways-lens" options={lenses} initial="Contemplative & Mystic" />
            <PreferenceGroup legend="Reading style" name="pathways-style" options={styles} initial="Reflective Essay" />
            <PreferenceGroup legend="Celestial context" name="pathways-sky" options={skies} initial="Collective Sky">
              <label className="pathways-sun-sign">
                Sun sign
                <select defaultValue="">
                  <option value="" disabled>Choose your Sun sign</option>
                  {['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'].map(sign => <option key={sign}>{sign}</option>)}
                </select>
              </label>
            </PreferenceGroup>
          </div>
        </section>

        <section id="tiers" className="pathways-tiers">
          <div className="pathways-wrap pathways-section">
            <div className="pathways-section-heading">
              <SectionHeading label="The subscription">A small fee to support independent curation.</SectionHeading>
              <p className="pathways-lead">The Acuity Library remains free and open. Pathways membership would support the work of curating and delivering these letters.</p>
            </div>
            <div className="pathways-plans">
              <article className="pathways-plan">
                <p className="pathways-kicker">Shared editions</p>
                <h3>Curated Pathways</h3>
                <p>Letters shared by readers who choose the same rhythm, lens and style.</p>
                <ul>
                  <li><Check aria-hidden="true" />Daily, weekly or monthly delivery</li>
                  <li><Check aria-hidden="true" />Your choice of traditions and reading style</li>
                  <li><Check aria-hidden="true" />Source-linked passages and matched practices</li>
                  <li><Check aria-hidden="true" />Collective sky or Sun-sign context</li>
                </ul>
              </article>
              <article className="pathways-plan pathways-plan-personal">
                <p className="pathways-kicker">Individual editions</p>
                <h3>Personalised Weekly</h3>
                <p>A weekly letter composed around the questions you are exploring.</p>
                <ul>
                  <li><Check aria-hidden="true" />A synthesis tailored to your themes and intentions</li>
                  <li><Check aria-hidden="true" />Passages and practices chosen for your week</li>
                  <li><Check aria-hidden="true" />Optional natal transit perspective</li>
                  <li><Check aria-hidden="true" />Links to continue the inquiry in Acuity’s tools</li>
                </ul>
              </article>
            </div>
            <p className="pathways-pricing-note">Subscriptions are currently closed. Monthly pricing is to be confirmed.</p>
          </div>
        </section>

        <section className="pathways-wrap pathways-section pathways-questions">
          <div>
            <SectionHeading label="Your control">You authorise what arrives.</SectionHeading>
            <p className="pathways-lead">Pathways is being designed so you can change your preferences, pause your letters or leave. If you choose natal personalisation, the intention is to keep birth details in your private Acuity record.</p>
          </div>
          <div id="questions">
            <p className="pathways-kicker">Questions</p>
            <h2>Before you subscribe.</h2>
            <div className="pathways-faq-list">
              {questions.map(([question, answer]) => (
                <details key={question}>
                  <summary>{question}<ChevronDown aria-hidden="true" size={17} /></summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="pathways-footer">
        <div className="pathways-wrap">
          <div className="pathways-footer-top">
            <PathwaysBrand />
            <p>Questions or suggestions for a tradition to include? <a href="mailto:hello@acuity.institute">Write to us <ArrowUpRight aria-hidden="true" size={14} /></a></p>
          </div>
          <nav aria-label="Acuity Institute links">
            <a href="/tools/">The Tools</a>
            <a href="/library/">The Library</a>
            <a href="https://one.acuity.institute/">Acuity.One</a>
            <a href="/blog/">Acuity News</a>
            <a href="/privacy/">Privacy</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
