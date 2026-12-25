import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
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
import { TURNSTILE_SITE_KEY } from '../../lib/turnstile';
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
      <a className="librarian-card-title" href={record.pageUrl || `/library/${encodeURIComponent(record.id)}/`}>
        {record.title}
      </a>
      <div className="librarian-card-meta">
        {[record.author, record.translator && `trans. ${record.translator}`, record.period].filter(Boolean).join(' · ')}
      </div>
      <div className="librarian-card-actions">
        <a className="librarian-card-link" href={record.pageUrl || `/library/${encodeURIComponent(record.id)}/`}>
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
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetRef = useRef<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  // Auto-send queued prompts from "Ask me about this record" or URL ?ask=
  useEffect(() => {
    if (!open || mode !== 'chat' || !pendingPrompt) return;
    const prompt = consumePendingPrompt();
    if (prompt) void chat.sendMessage(prompt, context);
  }, [open, mode, pendingPrompt, consumePendingPrompt, chat, context]);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [chat.messages, voice.transcript, voice.pinnedCards]);

  // Turnstile tokens are single-use: once /voice-token has verified one, it can never be
  // accepted again. Reset the widget (and clear the stored token) after every attempt and
  // whenever a call ends or fails, so each retry gets a fresh token.
  const resetTurnstile = useCallback(() => {
    setTurnstileToken('');
    const id = turnstileWidgetRef.current;
    if (id && window.turnstile) {
      try { window.turnstile.reset(id); } catch { /* widget already removed */ }
    }
  }, []);

  const prevVoiceStateRef = useRef(voice.state);
  useEffect(() => {
    const prev = prevVoiceStateRef.current;
    prevVoiceStateRef.current = voice.state;
    const wasActive = prev === 'connecting' || prev === 'listening' || prev === 'thinking' || prev === 'speaking';
    if (wasActive && (voice.state === 'ended' || voice.state === 'error' || voice.state === 'idle')) {
      resetTurnstile();
    }
  }, [voice.state, resetTurnstile]);

  const handleStartCall = async () => {
    if (!turnstileToken) return;
    const token = turnstileToken;
    // The token is spent by this attempt whether it succeeds or fails.
    setTurnstileToken('');
    try {
      await voice.startCall(context, token);
    } finally {
      resetTurnstile();
    }
  };

  // Lazily render invisible Turnstile only when the visitor enters Voice mode.
  useEffect(() => {
    if (!open || mode !== 'voice' || !turnstileRef.current) return;
    let cancelled = false;
    const mount = () => {
      if (cancelled || !turnstileRef.current || !window.turnstile || turnstileWidgetRef.current) return;
      turnstileWidgetRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action: 'librarian_voice',
        size: 'flexible',
        theme: 'dark',
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
        'timeout-callback': () => setTurnstileToken(''),
      });
    };
    if (window.turnstile) {
      mount();
    } else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = mount;
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
      if (turnstileWidgetRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetRef.current);
        turnstileWidgetRef.current = null;
      }
      setTurnstileToken('');
    };
  }, [open, mode]);

  const switchMode = (next: 'chat' | 'voice') => {
    if (next === 'chat' && (voice.state === 'connecting' || voice.state === 'listening' || voice.state === 'thinking' || voice.state === 'speaking')) {
      voice.stopCall();
    }
    setMode(next);
  };

  const handleClose = () => {
    if (voice.state === 'connecting' || voice.state === 'listening' || voice.state === 'thinking' || voice.state === 'speaking') {
      voice.stopCall();
    }
    closeWidget();
  };

  const handleDismiss = () => {
    if (voice.state === 'connecting' || voice.state === 'listening' || voice.state === 'thinking' || voice.state === 'speaking') {
      voice.stopCall();
    }
    dismissPill();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || chat.busy) return;
    const text = draft;
    setDraft('');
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
          onClick={handleDismiss}
          aria-label="Hide Digital Librarian"
          title="Hide Digital Librarian"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    );
  }

  const starters = starterPromptsFor(context);
  const voiceActive =
    voice.state === 'connecting' ||
    voice.state === 'listening' ||
    voice.state === 'thinking' ||
    voice.state === 'speaking';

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
    <aside className="librarian-panel" role="dialog" aria-label="Acuity Digital Librarian">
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
          <button type="button" className="librarian-icon-btn" onClick={handleClose} aria-label="Minimize Librarian">
            <Minus size={16} aria-hidden="true" />
          </button>
          <button type="button" className="librarian-icon-btn" onClick={handleDismiss} aria-label="Dismiss Librarian">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="librarian-context-bar">
        <span>{describeLibrarianContext(context)}</span>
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
          <div className="librarian-body" ref={feedRef}>
            {chat.messages.length === 0 ? (
              <div className="librarian-welcome">
                <h3>Begin with a question.</h3>
                <p>
                  Ask across 1,126 texts, compare translations, trace an idea across traditions, or explore the work
                  you have open.
                </p>
                <div className="librarian-starters">
                  {starters.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      className="librarian-starter"
                      onClick={() => void chat.sendMessage(prompt, context)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chat.messages.map(msg => (
                <div key={msg.id} className={`librarian-msg is-${msg.role}`}>
                  {msg.text}
                  {msg.status && <div className="librarian-msg-status">{msg.status}</div>}
                  {msg.cards && msg.cards.length > 0 && (
                    <div className="librarian-cards">
                      {msg.cards.map(card => (
                        <RecordCard key={card.id} record={card} onSelect={onSelectRecord} />
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          <form className="librarian-composer" onSubmit={handleSubmit}>
            <div className="librarian-composer-row">
              <textarea
                rows={1}
                placeholder="Ask about a text, author, or idea…"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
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
            <p className="librarian-footnote">
              Catalogue facts and interpretive thoughts are kept distinct. Switch to Call for voice discovery.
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
            <p className="librarian-voice-status">{voiceLabel}</p>
            {(voiceActive || voice.elapsedSeconds > 0) && (
              <p className="librarian-voice-timer">
                {formatTimer(voice.elapsedSeconds)} / {formatTimer(voice.maxCallSeconds)}
              </p>
            )}
          </div>

          <div className="librarian-voice-transcript" ref={feedRef}>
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
                  <RecordCard key={card.id} record={card} onSelect={onSelectRecord} />
                ))}
              </div>
            )}
          </div>

          <div className="librarian-turnstile-slot" ref={turnstileRef} />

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
            ) : (
              <button
                type="button"
                className="librarian-voice-start"
                onClick={() => void handleStartCall()}
                disabled={!turnstileToken}
                aria-disabled={!turnstileToken}
                title={turnstileToken ? undefined : 'Waiting for the human check to finish'}
              >
                <Phone size={15} aria-hidden="true" />{' '}
                {!turnstileToken
                  ? 'Verifying you’re human…'
                  : voice.state === 'ended' || voice.state === 'error'
                    ? 'Call again'
                    : 'Start voice call'}
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
