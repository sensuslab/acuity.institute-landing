import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';

const out = 'node_modules/.cache/librarian-widget-test.mjs';
let Widget, Provider, useLibrarian, createRoot;
const find = selector => document.querySelector(selector);
const click = selector => act(async () => find(selector).click());
const record = { id: 'tao-te-ching-legge', title: 'Tao Te Ching', author: 'Laozi' };

before(async () => {
  const { window } = new JSDOM('<body><div id="root"></div></body>', { url: 'https://acuity.institute/library/' });
  Object.assign(globalThis, {
    window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  Object.assign(window.HTMLDialogElement.prototype, {
    show() { this.open = true; },
    showModal() { this.open = true; this.modal = true; },
    close() { this.open = false; this.modal = false; },
  });
  await build({
    stdin: {
      contents: `export {default as Widget} from './LibrarianWidget';
        export {LibrarianProvider as Provider, useLibrarian} from './LibrarianContext';`,
      resolveDir: 'src/components/librarian',
    },
    outfile: out, bundle: true, packages: 'external', platform: 'node', format: 'esm', jsx: 'automatic',
    loader: { '.css': 'empty' },
  });
  ({ createRoot } = await import('react-dom/client'));
  ({ Widget, Provider, useLibrarian } = await import(new URL('../' + out, import.meta.url)));
});

async function mount(t) {
  let store;
  function App() {
    store = useLibrarian();
    return createElement(Widget);
  }
  const root = createRoot(find('#root'));
  t.after(async () => { await act(async () => root.unmount()); });
  await act(async () => root.render(createElement(Provider, null, createElement(App))));
  await act(async () => store.openWidget({ record }));
  return root;
}

test('record prompt expands, streams safe Markdown without moving the reader, then appends cards', async t => {
  let stream;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, body: init.body && JSON.parse(init.body) });
    if (init.method === 'POST') return Response.json({ sessionId: 'session_1' });
    return new Response(new ReadableStream({ start(controller) { stream = controller; } }));
  });
  const line = event => act(async () => stream.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n')));
  await mount(t);
  assert.equal(find('dialog').modal, true);
  assert.equal(find('.librarian-welcome h3').textContent, record.title);
  assert.equal(document.activeElement, find('textarea'));
  assert.equal(requests.length, 0);
  await click('.librarian-starter');
  assert.equal(requests[0].body.context.record.id, record.id);
  await line({ facts: [{ type: 'call.settled', data: { output: record } }] });
  assert.equal(find('.librarian-card'), null);
  const feed = find('.librarian-body');
  feed.scrollTop = 52;
  const delta = '## Editions\n\n**The Tao**\n\n- [Read](/library/)\n- [Bad](javascript:alert)\n\n<img src=x> ![remote](https://example.com/a)';
  await line({ progress: { type: 'content.delta', data: { kind: 'text', delta } } });
  assert.equal(find('.librarian-markdown strong').textContent, 'The Tao');
  assert.equal(find('.librarian-markdown li a').getAttribute('href'), '/library/');
  assert.equal(find('.librarian-markdown img, a[href^="javascript:"]'), null);
  assert.equal(find('.librarian-card'), null);
  // A long turn can span multiple Eve stream leases.
  await act(async () => stream.close());
  assert.match(requests[2].url, /startIndex=2$/);
  await line({ facts: [{ type: 'turn.settled', data: { outcome: 'completed' } }] });
  assert.equal(feed.scrollTop, 52);
  assert.equal(find('.librarian-card-title').textContent, record.title);
  assert.equal(find('.librarian-cards').previousElementSibling, find('.librarian-markdown'));
  await click('[aria-label="Return to compact chat"]');
  assert.equal(find('dialog').modal, false);
  assert.equal(find('.librarian-body'), feed);
});

const firstGreeting = 'Welcome to the Library! Do you have a question, or shall I give you examples of what you can ask?';
const repeatGreeting = 'How can I assist you with the Library?';

function voiceMocks(t, models) {
  window.localStorage.clear();
  const grants = [];
  const sockets = [];
  const tracks = [];
  let checks = 0;
  window.turnstile = {
    render(_, options) {
      assert.equal(options.action, 'librarian_voice');
      const token = 'check-' + ++checks;
      options.callback(token);
      return token;
    },
    remove() {},
    reset() { assert.fail('must not reset an active call'); },
  };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    async getUserMedia() {
      const track = Object.assign(new EventTarget(), { stop() { this.stopped = true; } });
      tracks.push(track);
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    },
  } });
  globalThis.AudioContext = class {
    currentTime = 0;
    async resume() {}
    async close() {}
    createMediaStreamSource() { return { connect() {} }; }
    createScriptProcessor() { return { connect() {}, disconnect() {} }; }
  };
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor() { sockets.push(this); }
    send(message) { this.sent.push(JSON.parse(message)); }
    close() { this.readyState = 3; }
    receive(message) { return act(async () => this.onmessage({ data: JSON.stringify(message) })); }
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.startsWith('/api/librarian/search?')) return Response.json({ records: [record] });
    assert.equal(url, '/api/librarian/voice-token');
    grants.push(JSON.parse(init.body).turnstile);
    return Response.json({ accessToken: 'test-grant', models });
  });
  return { grants, sockets, tracks, checkCount: () => checks };
}

test('voice survives state transitions and only spends a fresh challenge on deliberate retry', async t => {
  const { grants, sockets, tracks, checkCount } = voiceMocks(t);
  await mount(t);
  await click('.librarian-mode-btn');
  await click('.librarian-voice-start');
  const [ws] = sockets;
  ws.onopen();
  const { agent } = ws.sent[0];
  assert.deepEqual(agent.listen.provider, { type: 'deepgram', model: 'nova-3' });
  assert.deepEqual(agent.speak.provider, { type: 'deepgram', version: 'v2', model: 'flux-dennis-en' });
  assert.deepEqual(agent.think.provider, { type: 'google', model: 'gemini-3.8-flash' });
  assert.equal(agent.greeting, firstGreeting);
  assert.match(ws.sent[0].agent.think.prompt, /Tao Te Ching/);
  await ws.receive({ type: 'Welcome' });
  assert.match(find('.librarian-voice-status').textContent, /Connecting/);
  await ws.receive({ type: 'SettingsApplied' });
  assert.equal(find('.librarian-voice-status').textContent, 'Listening');
  await ws.receive({ type: 'AgentThinking' });
  await ws.receive({ type: 'FunctionCallRequest', functions: [
    { id: 'fn1', name: 'search_library', arguments: '{"query":"Tao"}', client_side: true },
  ] });
  assert.equal(ws.sent[1].type, 'FunctionCallResponse');
  assert.equal(JSON.parse(ws.sent[1].content).records[0].id, record.id);
  assert.equal(find('.librarian-card'), null);
  await ws.receive({ type: 'AgentStartedSpeaking' });
  await ws.receive({ type: 'ConversationText', role: 'assistant', content: 'Here is an edition.' });
  await ws.receive({ type: 'AgentAudioDone' });
  assert.ok(find('.librarian-card'));
  assert.equal(ws.readyState, 1);
  assert.equal(checkCount(), 1);
  assert.ok(!tracks[0].stopped);
  await click('.librarian-voice-end');
  assert.ok(tracks[0].stopped);
  assert.equal(ws.readyState, 3);
  assert.equal(checkCount(), 1);
  await click('.librarian-voice-start');
  await click('.librarian-voice-start');
  assert.deepEqual(grants, ['check-1', 'check-2']);
  sockets[1].onopen();
  assert.equal(sockets[1].sent[0].agent.greeting, repeatGreeting);
  await act(async () => ws.onclose({ code: 1000 }));
  assert.equal(sockets[1].readyState, 1);
  await act(async () => sockets[1].onclose({ code: 1006 }));
  assert.ok(tracks[1].stopped);
  assert.match(find('.librarian-msg.is-system').textContent, /1006/);
});

test('cancelling a pending microphone prompt stops a late stream without requesting a token', async t => {
  const { grants, sockets, tracks } = voiceMocks(t);
  const media = navigator.mediaDevices;
  const original = media.getUserMedia;
  let allow;
  media.getUserMedia = () => new Promise(resolve => { allow = () => resolve(original()); });
  await mount(t);
  await click('.librarian-mode-btn');
  await click('.librarian-voice-start');
  await click('.librarian-voice-end');
  await act(async () => allow());
  assert.ok(tracks[0].stopped);
  assert.equal(grants.length, 0);
  assert.equal(sockets.length, 0);
});

test('the welcome survives failed setup and a new widget remembers a connected call', async t => {
  const { sockets } = voiceMocks(t, { tts: 'aura-2-thalia-en', llm: 'gpt-4.1-mini' });
  const root = await mount(t);
  await click('.librarian-mode-btn');
  await click('.librarian-voice-start');
  sockets[0].onopen();
  const { agent } = sockets[0].sent[0];
  assert.equal(agent.greeting, firstGreeting);
  assert.deepEqual(agent.speak.provider, { type: 'deepgram', version: 'v1', model: 'aura-2-thalia-en' });
  assert.deepEqual(agent.think.provider, { type: 'open_ai', model: 'gpt-4.1-mini' });
  assert.equal(agent.listen.provider.model, 'nova-3');
  await sockets[0].receive({ type: 'Welcome' });
  await sockets[0].receive({ type: 'Error', description: 'Settings rejected' });
  await click('.librarian-voice-start');
  await click('.librarian-voice-start');
  sockets[1].onopen();
  assert.equal(sockets[1].sent[0].agent.greeting, firstGreeting);
  await sockets[1].receive({ type: 'SettingsApplied' });
  await act(async () => root.unmount());
  await mount(t);
  await click('.librarian-mode-btn');
  await click('.librarian-voice-start');
  sockets[2].onopen();
  assert.equal(sockets[2].sent[0].agent.greeting, repeatGreeting);
});
