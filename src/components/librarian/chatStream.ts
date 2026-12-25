// Parser for the eve 1.27 NDJSON session stream used by the Library chat proxy.
//
// Wire format (stream version 27):
//   event line:      {"at":"...","facts":[{"type":"content.completed","data":{...}}, ...]}
//   progress record: {"progress":{"type":"content.delta","data":{"delta":"...","kind":"text"}}}
//   transport:       {"$eve":"heartbeat"} | {"$eve":"position","next":N} | {"$eve":"stream.lease-ended"} | {"$eve":"stream.ended"}
//
// Cursor: eve numbers stored lines; event lines ({at, facts}) and stored progress records ({progress}) both count.
// Live progress arrives wrapped as a transport record and is not stored. A "$eve":"position" record reports the next stored line explicitly.
import type { LibrarianRecordSummary } from './types';

export type ChatTurnState = {
  /** Streamed reply text assembled from content.delta progress records. */
  deltaText: string;
  /** partId of the text part currently being streamed, when known. */
  deltaPartId: string | null;
  /** partId -> kind, learned from deltas that carry a kind. */
  partKinds: Record<string, string>;
  /** Final reply text from content.completed (phase "reply"); authoritative when present. */
  finalText: string | null;
  cards: LibrarianRecordSummary[];
  status: string | null;
  /** Turn id of the turn this request started, learned from turn.started. */
  turnId: string | null;
  settled: boolean;
  outcome: string | null;
  error: string | null;
  /** Next stored stream line to read on the following turn (startIndex). */
  nextIndex: number;
};

export function createChatTurnState(startIndex = 0): ChatTurnState {
  return {
    deltaText: '',
    deltaPartId: null,
    partKinds: {},
    finalText: null,
    cards: [],
    status: 'Thinking…',
    turnId: null,
    settled: false,
    outcome: null,
    error: null,
    nextIndex: startIndex,
  };
}

export function assistantText(state: ChatTurnState): string {
  return (state.finalText ?? state.deltaText).trim();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value;
  try { return JSON.parse(trimmed); } catch { return value; }
}

function toCard(item: unknown): LibrarianRecordSummary | null {
  if (!isObject(item)) return null;
  const id = str(item.id) ?? str(item.record_id) ?? str(item.recordId);
  const title = str(item.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    author: str(item.author),
    translator: str(item.translator) || undefined,
    period: str(item.period),
    collection: str(item.collection),
    shortDescription: str(item.shortDescription),
    ttsUrl: str(item.ttsUrl),
    hasAudio: Boolean(item.hasAudio),
    pageUrl: str(item.pageUrl) ?? str(item.url) ?? '/library/' + encodeURIComponent(id) + '/',
    readerUrl: str(item.readerUrl) ?? '/library/?book=' + encodeURIComponent(id),
    formats: Array.isArray(item.formats) ? item.formats.filter((f): f is string => typeof f === 'string') : undefined,
  };
}

/** Collect catalogue records from a tool output (records[], cards[], editions[], or a single record). */
export function extractCardsFromToolOutput(raw: unknown, depth = 0): LibrarianRecordSummary[] {
  const value = parseMaybeJson(raw);
  if (!value || typeof value !== 'object' || depth > 3) return [];
  if (Array.isArray(value)) return value.map(toCard).filter((c): c is LibrarianRecordSummary => Boolean(c));
  const obj = value as Record<string, unknown>;
  const out: LibrarianRecordSummary[] = [];
  for (const key of ['records', 'cards', 'editions']) {
    const list = parseMaybeJson(obj[key]);
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const card = toCard(item);
      if (card) out.push(card);
    }
  }
  // get_enriched_record returns the record itself.
  if (!out.length) {
    const single = toCard(obj) ?? toCard(parseMaybeJson(obj.record));
    if (single) out.push(single);
  }
  // Some MCP results wrap the payload as { content: [{ type: 'text', text: '<json>' }] }.
  if (!out.length && Array.isArray(obj.content)) {
    for (const part of obj.content) {
      if (isObject(part) && typeof part.text === 'string') out.push(...extractCardsFromToolOutput(part.text, depth + 1));
    }
  }
  if (!out.length && obj.output !== undefined) out.push(...extractCardsFromToolOutput(obj.output, depth + 1));
  return out;
}

function addCards(state: ChatTurnState, incoming: LibrarianRecordSummary[]) {
  if (!incoming.length) return;
  const seen = new Set(state.cards.map(c => c.id));
  const merged = [...state.cards];
  for (const card of incoming) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    merged.push(card);
  }
  state.cards = merged.slice(0, 6);
}

function toolLabel(name: string | undefined) {
  const clean = (name ?? '').replace(/^acuity-library__/, '').replace(/^eve__/, '');
  if (!clean || clean === 'search' || clean === 'tool') return 'the catalogue';
  return clean.replace(/_/g, ' ');
}

function handleProgress(state: ChatTurnState, progress: Record<string, unknown>) {
  const type = str(progress.type) ?? '';
  const data = isObject(progress.data) ? progress.data : {};
  if (type === 'content.delta') {
    const partId = str(data.partId) ?? null;
    if (partId && str(data.kind)) state.partKinds[partId] = String(data.kind);
    const kind = str(data.kind) ?? (partId ? state.partKinds[partId] : undefined);
    if (kind === 'reasoning') return;
    const delta = str(data.delta) ?? '';
    if (!delta) return;
    // A new text part (for example the reply after narration) replaces earlier streamed text.
    if (partId && state.deltaPartId && partId !== state.deltaPartId) state.deltaText = '';
    if (partId) state.deltaPartId = partId;
    state.deltaText += delta;
    state.status = null;
  } else if (type === 'call.input') {
    if (!assistantText(state)) state.status = 'Consulting ' + toolLabel(str(data.name)) + '…';
  }
}

function legacyFact(state: ChatTurnState, kind: string, fact: Record<string, unknown>) {
  if (kind === 'message.delta' || kind === 'text.delta' || kind === 'assistant.delta') {
    const delta = str(fact.delta) ?? str(fact.text) ?? '';
    if (delta) { state.deltaText += delta; state.status = null; }
  } else if (kind === 'message.completed' || kind === 'assistant.message') {
    const text = str(fact.text) ?? str(fact.content) ?? '';
    if (text) { state.finalText = text; state.status = null; }
  } else if (kind === 'tool.completed' || kind === 'call.completed') {
    addCards(state, extractCardsFromToolOutput(fact.result ?? fact.output));
  }
}

function handleFact(state: ChatTurnState, fact: Record<string, unknown>) {
  const type = str(fact.type) ?? str(fact.kind) ?? '';
  const data = isObject(fact.data) ? fact.data : {};
  const scope = isObject(fact.scope) ? fact.scope : {};

  switch (type) {
    case 'turn.started': {
      const id = str(data.turnId) ?? str(scope.turnId);
      if (id && !state.turnId) state.turnId = id;
      return;
    }
    case 'content.completed': {
      const kind = str(data.kind) ?? 'text';
      if (kind !== 'text' || data.phase !== 'reply') return;
      const value = str(data.value);
      if (value && value.trim()) {
        state.finalText = value;
        state.status = null;
      }
      return;
    }
    case 'call.requested': {
      const capability = isObject(data.capability) ? data.capability : {};
      if (!assistantText(state)) {
        state.status = 'Consulting ' + toolLabel(str(capability.name) ?? str(data.name) ?? str(fact.name)) + '…';
      }
      return;
    }
    case 'call.settled': {
      if (data.outcome && data.outcome !== 'completed') return;
      addCards(state, extractCardsFromToolOutput(data.output ?? fact.output ?? fact.result));
      return;
    }
    case 'turn.settled': {
      const id = str(data.turnId) ?? str(scope.turnId);
      // Ignore a previous turn's settlement if it is replayed.
      if (state.turnId && id && id !== state.turnId) return;
      state.settled = true;
      state.outcome = str(data.outcome) ?? 'completed';
      state.status = null;
      return;
    }
    case 'turn.failed':
    case 'session.failed': {
      state.settled = true;
      state.outcome = 'failed';
      state.error = str(data.message) ?? null;
      return;
    }
    default:
      legacyFact(state, type, fact);
  }
}

/**
 * Apply one NDJSON line to the turn state. Returns true when the current turn has settled
 * and the reader should stop, instead of waiting for the ~60 s stream lease to end.
 */
export function applyStreamLine(state: ChatTurnState, rawLine: string): boolean {
  const line = rawLine.trim();
  if (!line) return state.settled;
  let event: unknown;
  try { event = JSON.parse(line); } catch { return state.settled; }
  if (!isObject(event)) return state.settled;

  if (typeof event.$eve === 'string') {
    if (event.$eve === 'position' && typeof event.next === 'number' && Number.isSafeInteger(event.next)) {
      state.nextIndex = Math.max(state.nextIndex, event.next);
    }
    if (event.$eve === 'stream.ended') state.settled = true;
    return state.settled;
  }

  if (typeof event.progress === 'string') {
    if (event.progress.trim()) state.status = event.progress.trim();
    return state.settled;
  }
  if (isObject(event.progress)) {
    // Stored progress records occupy a stream line, so they advance the cursor too.
    state.nextIndex += 1;
    handleProgress(state, event.progress);
    return state.settled;
  }

  if (Array.isArray(event.facts)) {
    // Stored event lines advance the cursor; the next turn resumes after this line.
    state.nextIndex += 1;
    for (const fact of event.facts) {
      if (isObject(fact)) handleFact(state, fact);
    }
  }
  return state.settled;
}
