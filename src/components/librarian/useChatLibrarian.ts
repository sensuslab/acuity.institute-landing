import { useCallback, useEffect, useRef, useState } from 'react';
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

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  const readNdjsonStream = useCallback(async (sessionId: string, assistantMsgId: string, signal: AbortSignal) => {
    const openStream = async (cursor: number) => {
      const query = cursor > 0 ? '?startIndex=' + cursor : '';
      const response = await fetch(
        '/api/librarian/chat/session/' + encodeURIComponent(sessionId) + '/stream' + query,
        { headers: { Accept: 'application/x-ndjson' }, signal },
      );
      if (!response.ok || !response.body) throw new Error('Could not open response stream.');
      return response.body.getReader();
    };
    const turn = createChatTurnState(streamIndexRef.current);

    const patchAssistant = (patch: Partial<LibrarianMessage>) => {
      setMessages(prev => prev.map(m => (m.id === assistantMsgId ? { ...m, ...patch } : m)));
    };

    // Keep tool results in the turn until the explanation is complete. Batch
    // progress within a network chunk so a burst of deltas renders only once.
    let renderedText = '';
    let renderedStatus = '';
    const renderProgress = () => {
      const text = assistantText(turn);
      const status = turn.status ?? '';
      if (text === renderedText && status === renderedStatus) return;
      renderedText = text;
      renderedStatus = status;
      patchAssistant({ text, status: status || undefined });
    };

    // An Eve lease can expire mid-answer. Resume the same turn at its stored
    // line cursor rather than treating a partial reply as a completed message.
    for (let attempt = 0; !turn.settled; attempt++) {
      const before = turn.nextIndex;
      const reader = await openStream(turn.nextIndex);
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!turn.settled) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split('\n');
          buffer = done ? '' : lines.pop() ?? '';
          for (const line of lines) {
            if (applyStreamLine(turn, line)) break;
          }
          if (!turn.settled) renderProgress();
          if (done) break;
        }
      } finally {
        try { await reader.cancel(); } catch { /* already closed */ }
      }
      if (!turn.settled && (attempt >= 3 || turn.nextIndex === before)) {
        throw new Error('The response was interrupted. Please try again.');
      }
    }

    streamIndexRef.current = turn.nextIndex;
    const text = assistantText(turn);
    const failed = turn.error || (turn.outcome && turn.outcome !== 'completed');
    patchAssistant({
      text: failed ? turn.error || 'The Librarian could not finish this reply. Please try again.' : text || FALLBACK_REPLY,
      status: undefined,
      cards: !failed && text ? turn.cards : undefined,
    });
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, context: LibrarianContext) => {
      const text = rawText.trim();
      if (!text || streamAbortRef.current) return;
      const controller = new AbortController();
      streamAbortRef.current = controller;
      setError(null);
      setBusy(true);

      const userMsg: LibrarianMessage = { id: makeId('u'), role: 'user', text, recordTitle: context.record?.title, createdAt: Date.now() };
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
          signal: controller.signal,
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

        await readNdjsonStream(sid, assistantMsgId, controller.signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        sessionIdRef.current = null;
        streamIndexRef.current = 0;
        setError(msg);
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMsgId && !m.text
              ? { ...m, role: 'system', text: msg, status: undefined }
              : m.id === assistantMsgId
                ? { ...m, status: msg }
                : m,
          ),
        );
      } finally {
        streamAbortRef.current = null;
        setBusy(false);
      }
    },
    [readNdjsonStream],
  );

  return { messages, busy, error, sendMessage };
}
