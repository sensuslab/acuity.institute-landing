import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { build } from 'esbuild';

const OUT = 'node_modules/.cache/acuity-librarian-chat-stream.mjs';
let mod;

before(async () => {
  await build({ entryPoints: ['src/components/librarian/chatStream.ts'], outfile: OUT, bundle: true, platform: 'node', format: 'esm' });
  mod = await import(new URL('../' + OUT, import.meta.url).href);
});

// Real eve 1.27 stream captured from production on 25 Dec 2026 (Tao Te Ching query), if present.
const CAPTURE = new URL('./fixtures/librarian-eve-stream.ndjson', import.meta.url);

const sample = [
  '{"$eve":"heartbeat"}',
  '{"at":"t","facts":[{"type":"session.started","data":{}},{"type":"delivery.admitted","data":{}}]}',
  '{"at":"t","facts":[{"type":"turn.started","data":{"turnId":"turn_0"},"scope":{"turnId":"turn_0"}}]}',
  '{"progress":{"type":"content.delta","data":{"delta":"Let me ","kind":"reasoning","partId":"run_0.0"}}}',
  '{"at":"t","facts":[{"type":"content.completed","data":{"kind":"reasoning","phase":"narration","partId":"run_0.0","value":"Let me search"}}]}',
  '{"progress":{"type":"call.input","data":{"callId":"c1","delta":"{","kind":"tool","name":"search_enriched_catalogue"}}}',
  '{"at":"t","facts":[{"type":"call.requested","data":{"callId":"c1","capability":{"kind":"tool","name":"search_enriched_catalogue"}}}]}',
  '{"at":"t","facts":[{"type":"call.settled","data":{"callId":"c1","outcome":"completed","output":{"records":[{"id":"tao-te-ching-legge","title":"Tao Te Ching","author":"Laozi","translator":"James Legge"}],"returned":1}}}]}',
  '{"at":"t","facts":[{"type":"call.settled","data":{"callId":"c2","outcome":"completed","output":{"id":"meditations","title":"Meditations","author":"Marcus Aurelius"}}}]}',
  '{"at":"t","facts":[{"type":"content.completed","data":{"kind":"text","phase":"narration","partId":"run_1.0","value":"Looking now."}}]}',
  '{"progress":{"type":"content.delta","data":{"delta":"Here ","kind":"text","partId":"run_2.0"}}}',
  '{"progress":{"type":"content.delta","data":{"delta":"are the editions.","partId":"run_2.0"}}}',
  '{"at":"t","facts":[{"type":"content.completed","data":{"kind":"text","phase":"reply","partId":"run_2.0","value":"Here are the editions."}}]}',
  '{"at":"t","facts":[{"type":"turn.settled","data":{"outcome":"completed","turnId":"turn_0"},"scope":{"turnId":"turn_0"}},{"type":"delivery.settled","data":{}}]}',
  '{"$eve":"heartbeat"}',
  '{"$eve":"stream.lease-ended"}',
];

function run(lines, startIndex = 0) {
  const state = mod.createChatTurnState(startIndex);
  let consumed = 0;
  let stopped = false;
  for (const line of lines) {
    consumed++;
    if (mod.applyStreamLine(state, line)) { stopped = true; break; }
  }
  return { state, consumed, stopped };
}

test('eve 1.27 stream: reply text, cards and turn settlement are read from the real event shapes', () => {
  const { state, stopped, consumed } = run(sample);
  assert.equal(stopped, true);
  assert.equal(consumed, sample.indexOf(sample.find(l => l.includes('turn.settled'))) + 1, 'stops at turn.settled, before heartbeats/lease end');
  assert.equal(mod.assistantText(state), 'Here are the editions.');
  assert.deepEqual(state.cards.map(c => c.id), ['tao-te-ching-legge', 'meditations']);
  assert.equal(state.cards[0].translator, 'James Legge');
  assert.equal(state.outcome, 'completed');
  // 9 stored event lines + 4 stored progress records; transport records are not counted.
  assert.equal(state.nextIndex, 13);
});

test('reasoning deltas and narration are not shown as the reply', () => {
  const { state } = run(sample.slice(0, 10));
  assert.equal(mod.assistantText(state), '');
  assert.match(state.status ?? '', /Consulting search enriched catalogue/);
});

test('streamed deltas render before content.completed arrives', () => {
  const { state } = run(sample.slice(0, 12));
  assert.equal(mod.assistantText(state), 'Here are the editions.');
});

test('follow-up cursor resumes after the previous turn and ignores a replayed older turn', () => {
  const first = run(sample).state;
  const next = first.nextIndex;
  const follow = [
    '{"$eve":"heartbeat"}',
    '{"at":"t","facts":[{"type":"turn.started","data":{"turnId":"turn_1"},"scope":{"turnId":"turn_1"}}]}',
    '{"at":"t","facts":[{"type":"turn.settled","data":{"outcome":"completed","turnId":"turn_0"}}]}',
    '{"progress":{"type":"content.delta","data":{"delta":"Second reply","kind":"text","partId":"run_3.0"}}}',
    '{"at":"t","facts":[{"type":"turn.settled","data":{"outcome":"completed","turnId":"turn_1"}}]}',
  ];
  const { state, stopped } = run(follow, next);
  assert.equal(stopped, true);
  assert.equal(mod.assistantText(state), 'Second reply');
  assert.equal(state.nextIndex, next + 4);
});

test('position transport records set the cursor explicitly', () => {
  const state = mod.createChatTurnState(0);
  mod.applyStreamLine(state, '{"$eve":"position","next":42}');
  assert.equal(state.nextIndex, 42);
});

test('captured production stream parses into the reply and catalogue cards', {}, () => {
  const lines = readFileSync(CAPTURE, 'utf8').split('\n').filter(Boolean);
  const { state, stopped } = run(lines);
  assert.equal(stopped, true);
  const text = mod.assistantText(state);
  assert.ok(text.length > 200, 'reply text extracted');
  assert.match(text, /Tao Te Ching/);
  assert.ok(state.cards.length >= 3, 'cards extracted from call.settled output');
  assert.ok(state.cards.some(c => c.id === 'tao-te-ching-legge'));
  const stored = lines.filter(l => { const e = JSON.parse(l); return Array.isArray(e.facts) || (e.progress && typeof e.progress === 'object'); }).length;
  assert.equal(state.nextIndex, stored);
});
