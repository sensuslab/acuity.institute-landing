import { useCallback, useEffect, useRef, useState } from 'react';
import { buildVoiceAgentSettings } from './voiceConfig';
import type { LibrarianContext, LibrarianRecordSummary, VoiceCallState } from './types';

export type VoiceTranscriptEntry = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};

const DEFAULT_MAX_CALL_SECONDS = 300; // 5-minute max call
const DEFAULT_IDLE_SECONDS = 60;
const TAB_HIDE_GRACE_MS = 15_000;

function floatToPcm16(input: Float32Array): ArrayBuffer {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out.buffer;
}

function downsampleTo16k(buffer: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return buffer;
  const ratio = inputRate / 16000;
  const newLen = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    result[i] = buffer[Math.min(buffer.length - 1, Math.floor(i * ratio))];
  }
  return result;
}

async function runVoiceTool(
  name: string,
  args: Record<string, unknown>,
  onCards: (records: LibrarianRecordSummary[]) => void,
): Promise<string> {
  try {
    if (name === 'search_library') {
      const qs = new URLSearchParams();
      if (typeof args.query === 'string') qs.set('q', args.query);
      if (typeof args.collection === 'string') qs.set('collection', args.collection);
      if (typeof args.period === 'string') qs.set('period', args.period);
      if (typeof args.format === 'string') qs.set('format', args.format);
      if (args.has_audio === true) qs.set('has_audio', 'true');
      qs.set('limit', String(Math.min(6, Math.max(1, Number(args.limit) || 4))));
      const res = await fetch(`/api/librarian/search?${qs.toString()}`);
      if (!res.ok) throw new Error('Search unavailable');
      const data = await res.json();
      const records: LibrarianRecordSummary[] = Array.isArray(data.records) ? data.records : [];
      if (records.length) onCards(records);
      return JSON.stringify({
        returned: records.length,
        records: records.map(r => ({
          id: r.id,
          title: r.title,
          author: r.author,
          translator: r.translator,
          period: r.period,
          summary: r.shortDescription,
          hasAudio: r.hasAudio,
          formats: r.formats,
        })),
      });
    }

    if (name === 'get_record_details') {
      const id = String(args.record_id || '').trim();
      const res = await fetch(`/api/librarian/record/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('Record not found');
      const record = await res.json();
      onCards([record]);
      return JSON.stringify({
        id: record.id,
        title: record.title,
        author: record.author,
        translator: record.translator,
        period: record.period,
        collection: record.collection,
        description: record.description,
        formats: record.formats,
        hasAudio: record.hasAudio,
        audioDuration: record.audioDuration,
      });
    }

    if (name === 'browse_era') {
      const qs = new URLSearchParams();
      if (typeof args.period === 'string') qs.set('period', args.period);
      if (typeof args.mode === 'string') qs.set('mode', args.mode);
      if (typeof args.collection === 'string') qs.set('collection', args.collection);
      qs.set('limit', String(Math.min(6, Math.max(1, Number(args.limit) || 4))));
      const res = await fetch(`/api/librarian/era?${qs.toString()}`);
      if (!res.ok) throw new Error('Era browse unavailable');
      const data = await res.json();
      const records: LibrarianRecordSummary[] = Array.isArray(data.records) ? data.records : [];
      if (records.length) onCards(records);
      return JSON.stringify({ period: data.period, returned: records.length, records });
    }

    if (name === 'search_passages') {
      const qs = new URLSearchParams();
      if (typeof args.query === 'string') qs.set('q', args.query);
      if (typeof args.record_id === 'string') qs.set('record_id', args.record_id);
      qs.set('limit', '2');
      const res = await fetch(`/api/librarian/passages?${qs.toString()}`);
      if (!res.ok) throw new Error('Passage search unavailable');
      return JSON.stringify(await res.json());
    }

    if (name === 'get_library_stats') {
      const res = await fetch('/api/librarian/stats');
      if (!res.ok) throw new Error('Stats unavailable');
      return JSON.stringify(await res.json());
    }

    return JSON.stringify({ ok: false, message: 'Unknown tool.' });
  } catch {
    return JSON.stringify({
      ok: false,
      message:
        'I am having trouble reaching the Library catalogue right now. Please let the visitor know gently and suggest switching to Chat or browsing directly.',
    });
  }
}

export function useVoiceLibrarian() {
  const [state, setState] = useState<VoiceCallState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxCallSeconds, setMaxCallSeconds] = useState(DEFAULT_MAX_CALL_SECONDS);
  const [transcript, setTranscript] = useState<VoiceTranscriptEntry[]>([]);
  const [pinnedCards, setPinnedCards] = useState<LibrarianRecordSummary[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);
  const lastActivityRef = useRef(Date.now());
  const idleSecondsRef = useRef(DEFAULT_IDLE_SECONDS);
  const maxSecondsRef = useRef(DEFAULT_MAX_CALL_SECONDS);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const clearPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try { src.stop(); } catch { /* already stopped */ }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    }
  }, []);

  const teardown = useCallback((nextState: VoiceCallState = 'ended') => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    clearPlayback();
    try { wsRef.current?.close(); } catch { /* ignore */ }
    wsRef.current = null;
    try { processorRef.current?.disconnect(); } catch { /* ignore */ }
    processorRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    setState(nextState);
  }, [clearPlayback]);

  const stopCall = useCallback(() => {
    teardown('ended');
  }, [teardown]);

  const toggleMute = useCallback(() => {
    setMuted(prev => {
      const next = !prev;
      mutedRef.current = next;
      return next;
    });
  }, []);

  // Auto-disconnect when the browser tab stays hidden to prevent idle billing.
  useEffect(() => {
    const onVis = () => {
      if (state === 'idle' || state === 'ended' || state === 'error') return;
      if (document.hidden) {
        hideTimerRef.current = window.setTimeout(() => teardown('ended'), TAB_HIDE_GRACE_MS);
      } else if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      teardown('idle');
    };
  }, [state, teardown]);

  const playPcm24k = useCallback((buffer: ArrayBuffer) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const pcm = new Int16Array(buffer);
    if (!pcm.length) return;
    const audioBuf = ctx.createBuffer(1, pcm.length, 24000);
    const channel = audioBuf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 0x8000;
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, nextPlayTimeRef.current);
    src.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuf.duration;
    activeSourcesRef.current.push(src);
    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter(item => item !== src);
    };
  }, []);

  const mergeCards = useCallback((incoming: LibrarianRecordSummary[]) => {
    setPinnedCards(prev => {
      const seen = new Set(prev.map(c => c.id));
      return [...incoming.filter(c => !seen.has(c.id)), ...prev].slice(0, 6);
    });
  }, []);

  const startCall = useCallback(
    async (context: LibrarianContext, turnstileToken?: string) => {
      setError(null);
      setTranscript([]);
      setPinnedCards([]);
      setElapsedSeconds(0);
      mutedRef.current = false;
      setMuted(false);
      setState('connecting');

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Microphone access is not supported in this browser. Please use Chat instead.');
        setState('error');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setError('Microphone permission was declined. You can still explore with Chat.');
        setState('error');
        return;
      }
      mediaStreamRef.current = stream;

      let accessToken = '';
      try {
        const res = await fetch('/api/librarian/voice-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(turnstileToken ? { turnstile: turnstileToken } : {}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.accessToken) {
          throw new Error(data?.error || 'Voice librarian is not available right now.');
        }
        accessToken = data.accessToken;
        if (Number.isFinite(data.maxCallSeconds)) {
          maxSecondsRef.current = data.maxCallSeconds;
          setMaxCallSeconds(data.maxCallSeconds);
        }
        if (Number.isFinite(data.idleDisconnectSeconds)) {
          idleSecondsRef.current = data.idleDisconnectSeconds;
        }
      } catch (err) {
        teardown('error');
        setError(err instanceof Error ? err.message : 'Unable to start voice session.');
        return;
      }

      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outputCtx;
      nextPlayTimeRef.current = outputCtx.currentTime;

      const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', ['bearer', accessToken]);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        lastActivityRef.current = Date.now();
        ws.send(JSON.stringify(buildVoiceAgentSettings(context)));
        const inputCtx = new AudioContext();
        inputCtxRef.current = inputCtx;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = evt => {
          if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const down = downsampleTo16k(evt.inputBuffer.getChannelData(0), inputCtx.sampleRate);
          ws.send(floatToPcm16(down));
        };
        source.connect(processor);
        processor.connect(inputCtx.destination);

        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          setElapsedSeconds(elapsed);
          const idleSec = (Date.now() - lastActivityRef.current) / 1000;
          if (elapsed >= maxSecondsRef.current || idleSec >= idleSecondsRef.current) {
            teardown('ended');
          }
        }, 1000);
      };

      ws.onmessage = async evt => {
        if (evt.data instanceof ArrayBuffer) {
          lastActivityRef.current = Date.now();
          playPcm24k(evt.data);
          return;
        }
        let msg: Record<string, unknown>;
        try { msg = JSON.parse(String(evt.data)); } catch { return; }
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'SettingsApplied' || type === 'Welcome') {
          setState('listening');
        } else if (type === 'UserStartedSpeaking') {
          lastActivityRef.current = Date.now();
          clearPlayback();
          setState('listening');
        } else if (type === 'AgentThinking') {
          lastActivityRef.current = Date.now();
          setState('thinking');
        } else if (type === 'AgentStartedSpeaking') {
          lastActivityRef.current = Date.now();
          setState('speaking');
        } else if (type === 'AgentAudioDone') {
          setState('listening');
        } else if (type === 'ConversationText') {
          lastActivityRef.current = Date.now();
          const role = msg.role === 'user' ? 'user' : 'assistant';
          const text = typeof msg.content === 'string' ? msg.content.trim() : '';
          if (text) {
            setTranscript(prev => [
              ...prev.slice(-24),
              { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role, text },
            ]);
          }
        } else if (type === 'FunctionCallRequest') {
          lastActivityRef.current = Date.now();
          const fns = Array.isArray(msg.functions) ? msg.functions : [];
          for (const rawFn of fns) {
            const fn = rawFn as Record<string, unknown>;
            const fnId = String(fn.id || '');
            const fnName = String(fn.name || '');
            let parsedArgs: Record<string, unknown> = {};
            try {
              parsedArgs = typeof fn.arguments === 'string' ? JSON.parse(fn.arguments) : (fn.arguments as Record<string, unknown>) || {};
            } catch {
              parsedArgs = {};
            }
            if (fnName === 'end_call') {
              ws.send(JSON.stringify({ type: 'FunctionCallResponse', id: fnId, name: fnName, content: '{"ended":true}' }));
              window.setTimeout(() => teardown('ended'), 1200);
              continue;
            }
            const content = await runVoiceTool(fnName, parsedArgs, mergeCards);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'FunctionCallResponse', id: fnId, name: fnName, content }));
            }
          }
        } else if (type === 'Error') {
          setError(typeof msg.description === 'string' ? msg.description : 'Voice connection encountered an error.');
          teardown('error');
        }
      };

      ws.onerror = () => {
        setError('Could not connect to the voice service. Please try Chat instead.');
        teardown('error');
      };
      ws.onclose = () => {
        setState(prev => (prev === 'error' ? 'error' : 'ended'));
      };
    },
    [clearPlayback, mergeCards, playPcm24k, teardown],
  );

  return {
    state,
    error,
    muted,
    elapsedSeconds,
    maxCallSeconds,
    transcript,
    pinnedCards,
    startCall,
    stopCall,
    toggleMute,
  };
}
