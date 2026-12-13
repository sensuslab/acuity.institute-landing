import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Check, Hexagon, LockKeyhole } from 'lucide-react';
import { areas, getQuestions, type Answers, type Area, type Question } from '../feedback/questions';
import { HUMAN_CHECK_FAILED, HUMAN_CHECK_PENDING, useTurnstile } from '../lib/turnstile';
import './feedback.css';

function entry() {
  const params = new URLSearchParams(window.location.search);
  const area = params.get('area');
  const preselected = area && Object.prototype.hasOwnProperty.call(areas, area) ? [area as Area] : [];
  const proof = new URLSearchParams(window.location.hash.slice(1)).get('proof') ?? '';
  return { preselected, proof, member: params.get('member') === '1' };
}

function selected(value: string | string[] | undefined, option: string) {
  return Array.isArray(value) ? value.includes(option) : value === option;
}

function optionLabel(question: Question, option: string) {
  return question.id === 'areas' ? areas[option as Area].name : option;
}

export default function FeedbackPage() {
  const [start] = useState(entry);
  const [answers, setAnswers] = useState<Answers>((): Answers => start.preselected.length ? { areas: start.preselected } : {});
  const [cursor, setCursor] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const submission = useRef<string>();
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const steps = useMemo(() => getQuestions(answers, start.member, start.preselected), [answers, start]);
  const index = Math.min(cursor, steps.length - 1);
  const step = steps[index];
  const value = answers[step.id];
  const text = typeof value === 'string' ? value : '';
  const pickedAreas = Array.isArray(answers.areas) ? answers.areas as Area[] : [];
  const reply = answers.reply === 'I’d like to be contacted back';
  const missingProof = start.member && !start.proof;
  const needsHumanCheck = step.kind === 'review' && !start.member && !receipt && !missingProof;
  const human = useTurnstile('feedback', needsHumanCheck);
  const progress = receipt || step.kind === 'review' ? 100 : Math.round(index / Math.max(steps.length, 4) * 100);

  useEffect(() => {
    if (start.proof) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }, [start.proof]);

  useEffect(() => {
    questionHeading.current?.focus({ preventScroll: true });
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step.id, receipt]);

  function setValue(next: string | string[]) {
    setError('');
    setAnswers(previous => {
      const updated = { ...previous, [step.id]: next };
      if (step.id === 'reply' && next !== 'I’d like to be contacted back') {
        delete updated.email;
        delete updated.name;
      }
      return updated;
    });
  }

  function goTo(index: number) {
    setError('');
    setCursor(index);
  }

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const empty = Array.isArray(value) ? value.length === 0 : !text.trim();
    if (step.required && empty) {
      setError(step.options ? 'Choose an option to continue.' : 'Enter an answer to continue.');
      return;
    }
    if (step.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())) {
      setError('Enter an email address we can reply to.');
      return;
    }
    if (step.kind !== 'review') {
      goTo(index + 1);
      return;
    }
    if (needsHumanCheck && !human.token) {
      setError(HUMAN_CHECK_PENDING);
      return;
    }
    setBusy(true);
    setError('');
    try {
      submission.current ??= crypto.randomUUID();
      const visible = Object.fromEntries(steps.flatMap(question => {
        const answer = answers[question.id];
        return answer?.length ? [[question.id, answer]] : [];
      }));
      const response = await fetch('/api/feedback', {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: submission.current, answers: visible, preselected: start.preselected, ...(start.member ? { proof: start.proof } : { turnstile: human.token }) }),
        signal: AbortSignal.timeout(28_000),
      });
      const result = await response.json();
      if (!response.ok || typeof result.reference !== 'string' || (!start.member && result.reference !== submission.current)) {
        setError(typeof result.message === 'string' ? result.message : 'We couldn’t save your feedback. Please try again.');
        return;
      }
      setReceipt(result.reference);
      setAnswers({});
    } catch {
      setError('We couldn’t confirm receipt. Your answers are still here. Please try again.');
    } finally {
      // Tokens are single-use: prepare a fresh check for any further attempt.
      if (!start.member) human.reset();
      setBusy(false);
    }
  }

  const help = step.help || (step.kind === 'many' ? 'Choose any that apply.' : undefined);
  return <div className="feedback-page">
    <header className="feedback-header">
      <a className="feedback-brand" href="/" aria-label="Acuity Institute home"><Hexagon size={22} strokeWidth={1.3} aria-hidden="true" /> ACUITY<span>.INSTITUTE</span></a>
      <a href="/privacy/" className="feedback-privacy"><LockKeyhole size={14} aria-hidden="true" /> Privacy</a>
    </header>
    {!missingProof && <div className="feedback-track" role="progressbar" aria-label="Questionnaire progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>}
    <main className="feedback-layout" id="main">
      <aside className="feedback-aside" aria-label="About this form">
        <div className="feedback-insignia" aria-hidden="true"><span>✧</span></div>
        <p className="feedback-caption">{start.member ? 'Acuity.One' : 'Acuity Institute'}</p>
        <p className="feedback-aside-title">{start.member ? 'Evaluate the experience.' : 'Help shape Acuity.'}</p>
        <p>{start.member ? 'Tell us what worked across the tools and where your task got stuck.' : 'Share a quick thought or tell us about the parts you’ve explored.'}</p>
        <p className="feedback-anonymous"><LockKeyhole size={14} aria-hidden="true" /> Anonymous by default</p>
      </aside>
      <div className="feedback-content">
      {receipt ? <section className="feedback-step" key="sent">
        <span className="feedback-received"><Check size={23} aria-hidden="true" /></span>
        <h1 ref={questionHeading} tabIndex={-1}>Thank you for sharing.</h1>
        <p>Your feedback has been received. Keep your reference if you need to get in touch.</p>
        <p className="feedback-receipt">{receipt}</p>
        <a href="/" className="feedback-primary">Back to Acuity <ArrowRight aria-hidden="true" size={19} /></a>
      </section> : missingProof ? <section className="feedback-step" key="unverified">
        <h1 ref={questionHeading} tabIndex={-1}>Start in the Acuity.One portal.</h1>
        <p>Open the evaluation from your signed-in portal to verify your membership. You can also give public feedback.</p>
        <a href="/feedback/" className="feedback-primary">Give public feedback <ArrowRight aria-hidden="true" size={19} /></a>
      </section> : <form ref={form} noValidate onSubmit={advance} onKeyDown={event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing || step.kind === 'review') return;
        const target = event.target as HTMLElement;
        if (target.tagName === 'BUTTON' || (target.tagName === 'TEXTAREA' && !event.metaKey && !event.ctrlKey)) return;
        event.preventDefault();
        form.current?.requestSubmit();
      }}>
        <section className="feedback-step" key={step.id}>
          <p className="feedback-caption">{step.section}</p>
          <h1 ref={questionHeading} tabIndex={-1} id="feedback-question">{step.title}</h1>
          {help && <p id="feedback-help">{help}</p>}
          {step.options && <fieldset className={`feedback-options ${step.kind === 'scale' ? 'feedback-scale' : ''} ${step.id === 'areas' ? 'feedback-areas' : ''}`} aria-labelledby="feedback-question" aria-describedby={help ? 'feedback-help' : undefined}>
            {step.options.map(option => {
              const checked = selected(value, option);
              return <label className={`feedback-option${checked ? ' feedback-selected' : ''}`} key={option}>
                <input type={step.kind === 'many' ? 'checkbox' : 'radio'} name={step.id} value={option} checked={checked} onChange={() => {
                  const current = Array.isArray(value) ? value : [];
                  setValue(step.kind === 'many' ? (checked ? current.filter(item => item !== option) : [...current, option]) : option);
                }} />
                {step.kind !== 'scale' && <span className="feedback-indicator" aria-hidden="true">{checked && <Check size={13} />}</span>}
                <span>{optionLabel(step, option)}{step.id === 'areas' && <small>{areas[option as Area].description}</small>}</span>
              </label>;
            })}
          </fieldset>}
          {step.endpoints && <div className="feedback-endpoints"><span>{step.endpoints[0]}</span><span>{step.endpoints[1]}</span></div>}
          {step.kind === 'text' && step.id !== 'name' && <textarea aria-labelledby="feedback-question" aria-describedby={help ? 'feedback-help' : undefined} aria-invalid={!!error} value={text} maxLength={1200} placeholder={step.required ? 'Type your answer…' : 'Type your answer (optional)…'} onChange={event => setValue(event.target.value)} />}
          {step.id === 'name' && <input type="text" autoComplete="name" maxLength={120} aria-labelledby="feedback-question" value={text} onChange={event => setValue(event.target.value)} />}
          {step.kind === 'email' && <input type="email" autoComplete="email" maxLength={254} aria-labelledby="feedback-question" value={text} aria-invalid={!!error} placeholder="you@example.com" onChange={event => setValue(event.target.value)} />}
          {step.kind === 'review' && <div className="feedback-summary">
            <p>{start.member ? 'Acuity.One evaluation' : pickedAreas.length ? 'Product feedback' : 'General feedback'}{pickedAreas.length > 0 && ` · ${pickedAreas.map(area => areas[area].name).join(', ')}`}</p>
            <p><LockKeyhole size={15} aria-hidden="true" /> {reply ? `Reply requested at ${answers.email}.` : 'You’re submitting anonymously.'}</p>
            {start.member && <p>Your membership proof contains no account details.</p>}
          </div>}
          {needsHumanCheck && <div className="feedback-human-check" ref={human.containerRef} />}
          {(error || (needsHumanCheck && human.failed)) && <p className="feedback-error" role="alert">{error || HUMAN_CHECK_FAILED}</p>}
          <div className="feedback-actions">
            <button type="submit" className="feedback-primary" disabled={busy || (needsHumanCheck && !human.token)}>{busy ? 'Sending…' : step.kind === 'review' ? 'Send feedback' : !step.required && (Array.isArray(value) ? value.length === 0 : !text) ? 'Skip' : 'Continue'} <ArrowRight size={19} aria-hidden="true" /></button>
            {step.kind !== 'review' && step.kind !== 'text' && <span className="feedback-enter">Press <kbd>Enter ↵</kbd> to continue</span>}
          </div>
          {index === 0 && <p className="feedback-note">Please leave private material and identifying details out of your answers. You can request a reply at the end.</p>}
        </section>
      </form>}
      </div>
    </main>
    {!receipt && !missingProof && <footer className="feedback-footer">
      <button type="button" className="feedback-back" aria-label="Previous question" disabled={index === 0 || busy} onClick={() => goTo(index - 1)}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
      <div className="feedback-navigation">
        <button type="button" aria-label="Next question" disabled={step.kind === 'review' || busy} onClick={() => form.current?.requestSubmit()}><ArrowDown size={18} aria-hidden="true" /></button>
      </div>
    </footer>}
  </div>;
}
