import { useCallback, useRef, useState } from 'react';
import type { LibrarianContext, LibrarianMessage, LibrarianRecordSummary } from './types';

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function extractCardsFromValue(value: unknown): LibrarianRecordSummary[] {
  if (!value || typeof value !== 'object') return [];
  const obj = value as Record<string, unknown>;
  const list = Array.isArray(obj.records) ? obj.records : Array.isArray(obj.cards) ? obj.cards : [];
  const out: LibrarianRecordSummary[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.title !== 'string') continue;
    out.push({
      id: r.id,
      title: r.title,
      author: typeof r.author === 'string' ? r.author : undefined,
      translator: typeof r.translator === 'string' ? r.translator : undefined,
      period: typeof r.period === 'string' ? r.period : undefined,
      collection: typeof r.collection === 'string' ? r.collection : undefined,
      shortDescription: typeof r.shortDescription === 'string' ? r.shortDescription : undefined,
      ttsUrl: typeof r.ttsUrl === 'string' ? r.ttsUrl : undefined,
      hasAudio: Boolean(r.hasAudio),
      pageUrl: typeof r.pageUrl === 'string' ? r.pageUrl : `/library/${encodeURIComponent(r.id)}/`,
      readerUrl: typeof r.readerUrl === 'string' ? r.readerUrl : `/library/?book=${encodeURIComponent(r.id)}`,
      formats: Array.isArray(r.formats) ? r.formats.filter((f): f is string => typeof f === 'string') : undefined,
    });
  }
  return out;
}

export function useChatLibrarian() {
  const [messages, setMessages] = useState<LibrarianMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    sessionIdRef.current = null;
    setMessages([]);
    setBusy(false);
    setError(null);
  }, []);

  const readNdjsonStream = useCallback(async (sessionId: string, assistantMsgId: string) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const response = await fetch(`/api/librarian/chat/session/${encodeURIComponent(sessionId)}/stream`, {
      method: 'GET',
      headers: { Accept: 'application/x-ndjson' },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error('Could not open response stream.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulatedText = '';
    let cards: LibrarianRecordSummary[] = [];

    const patchAssistant = (patch: Partial<LibrarianMessage>) => {
      setMessages(prev => prev.map(m => (m.id === assistantMsgId ? { ...m, ...patch } : m)));
    };

    const handleEvent = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }

      if (typeof event.progress === 'string' && event.progress.trim()) {
        patchAssistant({ status: event.progress.trim() });
      }

      const facts = Array.isArray(event.facts) ? event.facts : [];
      for (const rawFact of facts) {
        if (!rawFact || typeof rawFact !== 'object') continue;
        const fact = rawFact as Record<string, unknown>;
        const kind = typeof fact.type === 'string' ? fact.type : typeof fact.kind === 'string' ? fact.kind : '';

        if (kind === 'message.delta' || kind === 'text.delta' || kind === 'assistant.delta') {
          const delta = typeof fact.delta === 'string' ? fact.delta : typeof fact.text === 'string' ? fact.text : '';
          if (delta) {
            accumulatedText += delta;
            patchAssistant({ text: accumulatedText, status: undefined });
          }
        } else if (kind === 'message.completed' || kind === 'assistant.message' || kind === 'message.created') {
          if (fact.role === 'assistant' || kind !== 'message.created') {
            const text = typeof fact.text === 'string' ? fact.text : typeof fact.content === 'string' ? fact.content : '';
            if (text && text.length >= accumulatedText.length) {
              accumulatedText = text;
              patchAssistant({ text: accumulatedText, status: undefined });
            }
          }
        } else if (kind === 'tool.requested' || kind === 'call.requested') {
          const toolName = typeof fact.name === 'string' ? fact.name : typeof fact.tool === 'string' ? fact.tool : 'catalogue';
          patchAssistant({ status: `Consulting ${toolName.replace(/_/g, ' ')}…` });
        } else if (kind === 'tool.completed' || kind === 'call.completed') {
          const found = extractCardsFromValue(fact.result ?? fact.output);
          if (found.length) {
            const seen = new Set(cards.map(c => c.id));
            cards = [...cards, ...found.filter(c => !seen.has(c.id))].slice(0, 6);
            patchAssistant({ cards });
          }
        } else if (kind === 'turn.settled') {
          patchAssistant({ status: undefined });
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) handleEvent(part);
    }
    if (buffer.trim()) handleEvent(buffer);
    if (!accumulatedText.trim()) {
      patchAssistant({
        text: 'I reached the catalogue but did not receive a formatted reply. Please try rephrasing your question.',
        status: undefined,
      });
    } else {
      patchAssistant({ status: undefined });
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, context: LibrarianContext) => {
      const text = rawText.trim();
      if (!text || busy) return;
      setError(null);
      setBusy(true);

      const userMsg: LibrarianMessage = { id: makeId('u'), role: 'user', text, createdAt: Date.now() };
      const assistantMsgId = makeId('a');
      const placeholder: LibrarianMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        status: 'Thinking…',
        createdAt: Date.now(),
      };
      setMessages(prev => [...prev, userMsg, placeholder]);

      try {
        const isNew = !sessionIdRef.current;
        const endpoint = isNew
          ? '/api/librarian/chat/session'
          : `/api/librarian/chat/session/${encodeURIComponent(sessionIdRef.current!)}`;

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, context }),
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            typeof payload?.error === 'string'
              ? payload.error
              : 'The Librarian chat service is temporarily unavailable.',
          );
        }

        const sid = typeof payload?.sessionId === 'string' ? payload.sessionId : sessionIdRef.current;
        if (!sid) throw new Error('Invalid chat session response.');
        sessionIdRef.current = sid;

        await readNdjsonStream(sid, assistantMsgId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        setError(msg);
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMsgId && !m.text
              ? { ...m, role: 'system', text: msg, status: undefined }
              : m.id === assistantMsgId
                ? { ...m, status: undefined }
                : m,
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [busy, readNdjsonStream],
  );

  return { messages, busy, error, sendMessage, reset };
}
