import { useCallback, useRef, useState } from 'react';
import { applyStreamLine, assistantText, createChatTurnState } from './chatStream';
import type { LibrarianContext, LibrarianMessage } from './types';

function makeId(prefix: string) {
  return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
}

const FALLBACK_REPLY = 'I reached the catalogue but did not receive a formatted reply. Please try rephrasing your question.';

export function useChatLibrarian() {
  const [messages, setMessages] = useState<LibrarianMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  // Cursor into the eve session stream: the next stored line to read. Follow-up turns resume
  // from here so earlier turns are not replayed.
  const streamIndexRef = useRef(0);

  const reset = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    sessionIdRef.current = null;
    streamIndexRef.current = 0;
    setMessages([]);
    setBusy(false);
    setError(null);
  }, []);

  const readNdjsonStream = useCallback(async (sessionId: string, assistantMsgId: string) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const startIndex = streamIndexRef.current;
    const query = startIndex > 0 ? '?startIndex=' + encodeURIComponent(String(startIndex)) : '';
    const response = await fetch(
      '/api/librarian/chat/session/' + encodeURIComponent(sessionId) + '/stream' + query,
      {
        method: 'GET',
        headers: { Accept: 'application/x-ndjson' },
        signal: controller.signal,
      },
    );
    if (!response.ok || !response.body) {
      throw new Error('Could not open response stream.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const turn = createChatTurnState(startIndex);
    let buffer = '';

    const patchAssistant = (patch: Partial<LibrarianMessage>) => {
      setMessages(prev => prev.map(m => (m.id === assistantMsgId ? { ...m, ...patch } : m)));
    };

    const render = () => {
      const text = assistantText(turn);
      patchAssistant({
        ...(text ? { text } : {}),
        ...(turn.cards.length ? { cards: turn.cards } : {}),
        status: turn.settled ? undefined : turn.status ?? undefined,
      });
    };

    let settled = false;
    const handleLine = (line: string) => {
      if (settled) return;
      settled = applyStreamLine(turn, line);
      render();
    };

    try {
      while (!settled) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          handleLine(part);
          if (settled) break;
        }
      }
      if (!settled && buffer.trim()) handleLine(buffer);
    } finally {
      // Stop following the session stream as soon as this turn has settled; eve otherwise keeps
      // the connection open (heartbeats) until the ~60 s lease ends.
      try { await reader.cancel(); } catch { /* already closed */ }
      if (turn.nextIndex > streamIndexRef.current) streamIndexRef.current = turn.nextIndex;
    }

    const text = assistantText(turn);
    if (!text) {
      patchAssistant({
        text: turn.error || FALLBACK_REPLY,
        status: undefined,
        ...(turn.cards.length ? { cards: turn.cards } : {}),
      });
    } else {
      patchAssistant({ text, status: undefined, ...(turn.cards.length ? { cards: turn.cards } : {}) });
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
          : '/api/librarian/chat/session/' + encodeURIComponent(sessionIdRef.current!);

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
        if (sid !== sessionIdRef.current) streamIndexRef.current = 0;
        sessionIdRef.current = sid;

        await readNdjsonStream(sid, assistantMsgId);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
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
