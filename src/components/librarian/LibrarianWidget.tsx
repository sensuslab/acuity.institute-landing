import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Maximize2,
  Minimize2,
  Compass,
  Headphones,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Phone,
  PhoneOff,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { describeLibrarianContext, starterPromptsFor, useLibrarian } from './LibrarianContext';
import { useChatLibrarian } from './useChatLibrarian';
import { useVoiceLibrarian } from './useVoiceLibrarian';
import { AssistantReply } from './AssistantReply';
import { useTurnstile } from '../../lib/turnstile';
import type { LibrarianRecordSummary } from './types';
import './librarian.css';

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function RecordCard({
  record,
  onSelect,
}: {
  record: LibrarianRecordSummary;
  onSelect?: (id: string) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const edition = '/library/' + encodeURIComponent(record.id) + '/';
  const toggleTts = () => {
    if (!record.ttsUrl) return;
    if (!audioRef.current) {
      audioRef.current = new Audio(record.ttsUrl);
      audioRef.current.addEventListener('ended', () => setPlaying(false));
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      void audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  useEffect(() => () => { audioRef.current?.pause(); }, []);

  return (
    <article className="librarian-card">
      <a className="librarian-card-title" href={edition} target="_blank" rel="noopener noreferrer">
        {record.title}
      </a>
      <div className="librarian-card-meta">
        {[record.author, record.translator && `trans. ${record.translator}`, record.period].filter(Boolean).join(' · ')}
      </div>
      <div className="librarian-card-actions">
        <a className="librarian-card-link" href={edition} target="_blank" rel="noopener noreferrer">
          View edition <ArrowUpRight size={12} aria-hidden="true" />
        </a>
        {onSelect && (
          <button type="button" className="librarian-card-btn" onClick={() => onSelect(record.id)}>
            Open here
          </button>
        )}
        {record.ttsUrl && (
          <button type="button" className="librarian-card-btn" onClick={toggleTts}>
            <Volume2 size={12} aria-hidden="true" /> {playing ? 'Pause summary' : 'Listen'}
          </button>
        )}
        {record.hasAudio && (
          <a className="librarian-card-link" href={`/library/?book=${encodeURIComponent(record.id)}&audio=1`}>
            <Headphones size={12} aria-hidden="true" /> Audio
          </a>
        )}
      </div>
    </article>
  );
}

export default function LibrarianWidget() {
  const {
    open,
    expanded,
    setExpanded,
    mode,
    dismissed,
    suppressed,
    context,
    pinnedRecord,
    pendingPrompt,
    openWidget,
    closeWidget,
    dismissPill,
    setMode,
    clearPinnedRecord,
    consumePendingPrompt,
    onSelectRecord,
  } = useLibrarian();

  const chat = useChatLibrarian();
  const voice = useVoiceLibrarian();
  const [draft, setDraft] = useState('');
  const [verifyCall, setVerifyCall] = useState(true);
  const [askedRecord, setAskedRecord] = useState<LibrarianRecordSummary>();
  const [moreBelow, setMoreBelow] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const voiceFeedRef = useRef<HTMLDivElement>(null);
  const followVoice = useRef(true);
  const voiceActive = ['connecting', 'listening', 'thinking', 'speaking'].includes(voice.state);
  const checking = open && mode === 'voice' && !voiceActive && verifyCall;
  const check = useTurnstile('librarian_voice', checking);
  const showWelcome = !chat.messages.length || Boolean(pinnedRecord && askedRecord !== pinnedRecord);
  const lastMessageId = chat.messages[chat.messages.length - 1]?.id;

  useLayoutEffect(() => {
    const panel = dialogRef.current;
    if (!open || !panel) return;
    if (expanded) panel.showModal();
    else panel.show();
    return () => panel.close();
  }, [open, expanded]);

  useLayoutEffect(() => {
    if (open && mode === 'chat') composerRef.current?.focus({ preventScroll: true });
  }, [open, mode, pinnedRecord, expanded]);

  useLayoutEffect(() => {
    const input = composerRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }, [draft, expanded, open, mode]);

  // Position each new question once. Token, status and card updates never move the reader.
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const latest = feed.lastElementChild as HTMLElement | null;
    if (latest) {
      const top = latest.offsetTop - parseFloat(window.getComputedStyle(feed).paddingTop || '0');
      const reply = latest.querySelector<HTMLElement>('.is-assistant');
      // Leave the question visible unless it would push the answer below the fold.
      feed.scrollTop = reply && reply.offsetTop - top > feed.clientHeight / 2 ? reply.offsetTop : top;
    }
    const update = () => setMoreBelow(feed.scrollHeight - feed.clientHeight - feed.scrollTop > 48);
    const observer = new ResizeObserver(update);
    observer.observe(feed);
    if (latest) observer.observe(latest);
    feed.addEventListener('scroll', update);
    update();
    return () => {
      observer.disconnect();
      feed.removeEventListener('scroll', update);
    };
  }, [open, mode, lastMessageId, showWelcome, pinnedRecord]);

  useEffect(() => {
    const feed = voiceFeedRef.current;
    if (feed && followVoice.current) feed.scrollTop = feed.scrollHeight;
  }, [voice.transcript, voice.pinnedCards]);

  useEffect(() => {
    if (!open || mode !== 'chat' || !pendingPrompt || chat.busy) return;
    const prompt = consumePendingPrompt();
    if (prompt) {
      setAskedRecord(pinnedRecord);
      void chat.sendMessage(prompt, context);
    }
  }, [open, mode, pendingPrompt, consumePendingPrompt, chat, context, pinnedRecord]);

  // A record action can switch the provider back to text outside this widget.
  const { stopCall } = voice;
  useEffect(() => {
    if (voiceActive && (!open || mode !== 'voice')) stopCall();
  }, [open, mode, voiceActive, stopCall]);

  const handleStartCall = () => {
    if (!check.token || voiceActive) return;
    // Unmount the spent challenge. Only an explicit retry should request a fresh one.
    setVerifyCall(false);
    followVoice.current = true;
    void voice.startCall(context, check.token);
  };

  const switchMode = (next: 'chat' | 'voice') => {
    if (next === 'voice') setVerifyCall(true);
    setMode(next);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || chat.busy) return;
    const text = draft;
    setDraft('');
    setAskedRecord(pinnedRecord);
    void chat.sendMessage(text, context);
  };

  if (suppressed && !open) return null;
  if (!open && dismissed) return null;

  if (!open) {
    return (
      <div className="librarian-launcher" role="region" aria-label="Digital Librarian">
        <button type="button" className="librarian-launcher-main" onClick={() => openWidget({ mode: 'chat' })}>
          <span className="librarian-launcher-glyph" aria-hidden="true">
            <Compass size={15} strokeWidth={1.6} />
          </span>
          <span>Ask the Librarian</span>
        </button>
        <button
          type="button"
          className="librarian-launcher-dismiss"
          onClick={dismissPill}
          aria-label="Hide Digital Librarian"
          title="Hide Digital Librarian"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    );
  }

  const starters = starterPromptsFor(context);
  const openRecord = onSelectRecord && ((id: string) => {
    closeWidget();
    onSelectRecord(id);
  });

  const voiceLabel =
    voice.state === 'connecting'
      ? 'Connecting…'
      : voice.state === 'listening'
        ? voice.muted
          ? 'Microphone muted'
          : 'Listening'
        : voice.state === 'thinking'
          ? 'Consulting the catalogue…'
          : voice.state === 'speaking'
            ? 'Speaking'
            : voice.state === 'error'
              ? 'Unavailable'
              : voice.state === 'ended'
                ? 'Call ended'
                : 'Ready to speak';

  return (
    <dialog
      ref={dialogRef}
      className={expanded ? 'librarian-panel is-expanded' : 'librarian-panel'}
      aria-label="Acuity Digital Librarian"
      onCancel={event => { event.preventDefault(); closeWidget(); }}
      onKeyDown={event => {
        if (!expanded && event.key === 'Escape') closeWidget();
      }}
    >
      <header className="librarian-header">
        <div className="librarian-identity">
          <div className="librarian-identity-badge" aria-hidden="true">
            <Compass size={18} strokeWidth={1.4} />
          </div>
          <div>
            <h2>The Librarian</h2>
            <p>{mode === 'voice' ? 'Voice guide · Aura-2' : 'Acuity Open Library'}</p>
          </div>
        </div>
        <div className="librarian-header-actions">
          <button
            type="button"
            className={mode === 'voice' ? 'librarian-mode-btn is-voice' : 'librarian-mode-btn'}
            onClick={() => switchMode(mode === 'voice' ? 'chat' : 'voice')}
            aria-label={mode === 'voice' ? 'Switch to text chat' : 'Call the Librarian by voice'}
          >
            {mode === 'voice' ? (
              <>
                <MessageSquare size={13} aria-hidden="true" /> Chat
              </>
            ) : (
              <>
                <Phone size={13} aria-hidden="true" /> Call
              </>
            )}
          </button>
          <button type="button" className="librarian-icon-btn" onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? 'Return to compact chat' : 'Expand Librarian'} title={expanded ? 'Compact view' : 'Expand'}>
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" className="librarian-icon-btn" onClick={closeWidget} aria-label="Minimize Librarian">
            <Minus size={16} aria-hidden="true" />
          </button>
          <button type="button" className="librarian-icon-btn" onClick={dismissPill} aria-label="Dismiss Librarian">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="librarian-context-bar">
        <span title={context.record?.title}>{describeLibrarianContext(context)}</span>
        {pinnedRecord && (
          <button
            type="button"
            className="librarian-context-clear"
            onClick={clearPinnedRecord}
            aria-label="Clear focused record"
            title="Clear focused record"
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {mode === 'chat' ? (
        <>
          <div className="librarian-thread">
            <div className="librarian-body" ref={feedRef} tabIndex={0} aria-label="Conversation" role="region">
              {chat.messages.map((msg, index) => {
                if (msg.role !== 'user') return null;
                const reply = chat.messages[index + 1];
                return (
                  <section key={msg.id} className="librarian-turn">
                    <div className="librarian-msg is-user">
                      {msg.recordTitle && <small>{msg.recordTitle}</small>}
                      {msg.text}
                    </div>
                    {reply && <div className={`librarian-msg is-${reply.role}`}>
                      {reply.role === 'assistant' ? <AssistantReply text={reply.text} /> : reply.text}
                      {reply.status && <div role="status" className="librarian-msg-status">{reply.status}</div>}
                      {Boolean(reply.cards?.length) && (
                        <div className="librarian-cards">
                          <h4 className="librarian-section-label">From the catalogue</h4>
                          {reply.cards?.map(card => <RecordCard key={card.id} record={card} onSelect={openRecord} />)}
                        </div>
                      )}
                    </div>}
                  </section>
                );
              })}
              {showWelcome && (
                <div className="librarian-welcome">
                  {pinnedRecord ? (
                    <>
                      <div className="librarian-section-label"><BookOpen size={15} /> Ask about this edition</div>
                      <h3>{pinnedRecord.title}</h3>
                      <p>{[pinnedRecord.author, pinnedRecord.translator && 'Translated by ' + pinnedRecord.translator, pinnedRecord.period].filter(Boolean).join(' · ')}</p>
                      <p>Choose a question or write your own. The Librarian will use this edition to answer.</p>
                    </>
                  ) : (
                    <>
                      <h3>Begin with a question.</h3>
                      <p>Find a text, compare translations, or trace an idea across traditions.</p>
                    </>
                  )}
                  <div className="librarian-starters">
                    {starters.map(prompt => (
                      <button key={prompt} type="button" className="librarian-starter" disabled={chat.busy}
                        onClick={() => {
                          setAskedRecord(pinnedRecord);
                          void chat.sendMessage(prompt, context);
                        }}>
                        {prompt} <ArrowUpRight size={15} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {moreBelow && <button type="button" className="librarian-jump" aria-label="Jump to latest"
              onClick={() => { const feed = feedRef.current; if (feed) feed.scrollTop = feed.scrollHeight; }}>
              <ArrowDown size={16} />
            </button>}
          </div>
          <form className="librarian-composer" onSubmit={handleSubmit}>
            <div className="librarian-composer-row">
              <textarea
                ref={composerRef}
                rows={1}
                maxLength={2000}
                aria-label="Message the Librarian"
                placeholder={pinnedRecord ? 'Ask a question about this edition…' : 'Ask about a text, author, or idea…'}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
              />
              <button
                type="submit"
                className="librarian-send-btn"
                disabled={!draft.trim() || chat.busy}
                aria-label="Send message"
              >
                <Send size={15} aria-hidden="true" />
              </button>
            </div>
            <p className="librarian-footnote" role="status">
              {chat.busy ? 'The Librarian is responding…' : 'Check quotations and references against the original edition.'}
            </p>
          </form>
        </>
      ) : (
        <div className="librarian-voice">
          <div className="librarian-orb-stage">
            <div
              className={`librarian-orb${voice.state === 'listening' ? ' is-listening' : ''}${voice.state === 'speaking' ? ' is-speaking' : ''}${voice.state === 'thinking' ? ' is-thinking' : ''}`}
              aria-hidden="true"
            />
            <p role="status" className="librarian-voice-status">{voiceLabel}</p>
            {(voiceActive || voice.elapsedSeconds > 0) && (
              <p className="librarian-voice-timer">
                {formatTimer(voice.elapsedSeconds)} / {formatTimer(voice.maxCallSeconds)}
              </p>
            )}
          </div>

          <div className="librarian-voice-transcript" ref={voiceFeedRef} role="log" aria-label="Call transcript"
            onScroll={({ currentTarget: feed }) => { followVoice.current = feed.scrollHeight - feed.clientHeight - feed.scrollTop < 48; }}>
            {voice.error && <div className="librarian-msg is-system">{voice.error}</div>}
            {!voiceActive && !voice.transcript.length && !voice.error && (
              <p className="librarian-voice-note">
                Speak naturally to search the Library, explore eras, or ask about this work. Calls last up to 5 minutes.
                For deep multi-source passages and formatted citations, switch to Chat.
              </p>
            )}
            {voice.transcript.map(entry => (
              <div key={entry.id} className={`librarian-msg is-${entry.role}`}>
                {entry.text}
              </div>
            ))}
            {voice.pinnedCards.length > 0 && (
              <div className="librarian-cards">
                {voice.pinnedCards.map(card => (
                  <RecordCard key={card.id} record={card} onSelect={openRecord} />
                ))}
              </div>
            )}
          </div>

          {checking && <div className="librarian-turnstile-slot" ref={check.containerRef} />}

          <div className="librarian-voice-controls">
            {voiceActive ? (
              <>
                <button type="button" className="librarian-voice-mute" onClick={voice.toggleMute}>
                  {voice.muted ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
                  {voice.muted ? 'Unmute' : 'Mute'}
                </button>
                <button type="button" className="librarian-voice-end" onClick={voice.stopCall}>
                  <PhoneOff size={15} aria-hidden="true" /> End call
                </button>
              </>
            ) : check.failed && checking ? (
              <button type="button" className="librarian-voice-start" onClick={check.reset}>Retry human check</button>
            ) : !checking ? (
              <button type="button" className="librarian-voice-start" onClick={() => setVerifyCall(true)}>
                <Phone size={15} /> Call again
              </button>
            ) : (
              <button type="button" className="librarian-voice-start" onClick={handleStartCall} disabled={!check.token}>
                <Phone size={15} aria-hidden="true" />
                {check.token ? 'Start voice call' : 'Verifying you’re human…'}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
