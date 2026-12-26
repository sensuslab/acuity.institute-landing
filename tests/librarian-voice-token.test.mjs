import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { beforeEach, test } from 'node:test';

process.env.NODE_ENV = 'production';
process.env.DEEPGRAM_API_KEY = 'test-deepgram-key-not-real';
process.env.TURNSTILE_SECRET = 'test-turnstile-secret-not-real';
process.env.TURNSTILE_HOSTNAMES = 'acuity.institute,www.acuity.institute';

const { handleVoiceToken } = await import('../src/librarian/voice-token.mjs');
const { handleChatProxy } = await import('../src/librarian/chat-proxy.mjs');

const HUMAN_CHECK_FAILED = 'We couldn’t confirm you’re human. Please try again.';

function mockReq({ method = 'POST', url = '/api/librarian/voice-token', body = {}, ip = '203.0.113.1', headers = {} } = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.url = url;
  req.headers = { 'cf-connecting-ip': ip, origin: 'https://acuity.institute', ...headers };
  return req;
}

function mockRes() {
  const res = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    writeHead(status, headers = {}) { this.statusCode = status; for (const [k, v] of Object.entries(headers)) this.headers[k.toLowerCase()] = v; },
    write(chunk) { this.body += chunk; },
    end(chunk) { if (chunk) this.body += chunk; this.ended = true; },
  };
  return res;
}

let siteverifyCalls = [];
let grantCalls = 0;
let siteverifyResult = () => ({ success: true, action: 'librarian_voice', hostname: 'acuity.institute' });
const warnings = [];
console.warn = (...args) => { warnings.push(args.map(String).join(' ')); };

globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.includes('/turnstile/v0/siteverify')) {
    const params = init.body;
    siteverifyCalls.push(params.get('response'));
    return new Response(JSON.stringify(siteverifyResult(params.get('response'))), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (href.includes('api.deepgram.com/v1/auth/grant')) {
    grantCalls++;
    return new Response(JSON.stringify({ access_token: 'jwt-example', expires_in: 30 }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + href);
};

beforeEach(() => {
  siteverifyCalls = [];
  grantCalls = 0;
  warnings.length = 0;
  siteverifyResult = () => ({ success: true, action: 'librarian_voice', hostname: 'acuity.institute' });
});

async function voice(opts) {
  const res = mockRes();
  await handleVoiceToken(mockReq(opts), res);
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
}

test('voice-token: valid Turnstile token returns a Deepgram grant token', async () => {
  const r = await voice({ ip: '198.51.100.1', body: { turnstile: 'good-token' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.accessToken, 'jwt-example');
  assert.equal(grantCalls, 1);
});

test('voice-token: returns only the selected public model IDs alongside the grant', async t => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, VOICE_TTS_MODEL: ' aura-2-thalia-en ', VOICE_LLM_MODEL: 'gpt-4.1-mini' };
  const result = await voice({ ip: '198.51.100.62', body: { turnstile: 'good-token' } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.models, { tts: 'aura-2-thalia-en', llm: 'gpt-4.1-mini' });
});

test('voice-token: failed human checks do not consume the voice-session quota', async () => {
  const ip = '198.51.100.2';
  siteverifyResult = () => ({ success: false, 'error-codes': ['timeout-or-duplicate'] });
  for (let i = 0; i < 12; i++) {
    const r = await voice({ ip, body: { turnstile: 'used-token-' + i } });
    assert.equal(r.status, 403);
    assert.equal(r.body.error, HUMAN_CHECK_FAILED);
  }
  siteverifyResult = () => ({ success: true, action: 'librarian_voice', hostname: 'acuity.institute' });
  const ok = await voice({ ip, body: { turnstile: 'fresh-token' } });
  assert.equal(ok.status, 200, 'a fresh token still works after repeated failed checks');
});

test('voice-token: allows 10 verified sessions per 10 minutes, then 429 without spending the token', async () => {
  const ip = '198.51.100.3';
  for (let i = 0; i < 10; i++) {
    const r = await voice({ ip, body: { turnstile: 'tok-' + i } });
    assert.equal(r.status, 200, 'session ' + (i + 1));
  }
  const before = siteverifyCalls.length;
  const limited = await voice({ ip, body: { turnstile: 'tok-11' } });
  assert.equal(limited.status, 429);
  assert.equal(siteverifyCalls.length, before, 'rate-limited request does not consume the single-use token');
});

test('voice-token: coarse flood guard still limits abusive request volume', async () => {
  const ip = '198.51.100.4';
  siteverifyResult = () => ({ success: false, 'error-codes': ['invalid-input-response'] });
  let saw429 = false;
  for (let i = 0; i < 45; i++) {
    const r = await voice({ ip, body: { turnstile: 'bad-' + i } });
    if (r.status === 429) { saw429 = true; break; }
  }
  assert.equal(saw429, true);
});

test('turnstile failures log siteverify error-codes but never the token or secret', async () => {
  siteverifyResult = () => ({ success: false, 'error-codes': ['timeout-or-duplicate'] });
  await voice({ ip: '198.51.100.5', body: { turnstile: 'secret-token-value-xyz' } });
  siteverifyResult = () => ({ success: true, action: 'enquiry', hostname: 'acuity.institute' });
  await voice({ ip: '198.51.100.5', body: { turnstile: 'secret-token-value-abc' } });
  const log = warnings.join('\n');
  assert.match(log, /timeout-or-duplicate/);
  assert.match(log, /action mismatch/);
  assert.doesNotMatch(log, /secret-token-value/);
  assert.doesNotMatch(log, /test-turnstile-secret-not-real/);
});

test('turnstile missing token is rejected and logged without secrets', async () => {
  const r = await voice({ ip: '198.51.100.6', body: {} });
  assert.equal(r.status, 403);
  assert.match(warnings.join('\n'), /no Turnstile token/);
});

test('chat proxy forwards a numeric startIndex cursor to the eve agent and drops invalid values', async () => {
  process.env.LIBRARIAN_AGENT_URL = 'http://librarian.internal:8080';
  const seen = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return new Response('{"$eve":"stream.lease-ended"}\n', { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
  };
  try {
    for (const q of ['?startIndex=17', '?startIndex=abc', '?startIndex=-3', '']) {
      const res = mockRes();
      const req = mockReq({ method: 'GET', url: '/api/librarian/chat/session/wrun_abc/stream' + q });
      req.on = () => req;
      await handleChatProxy(req, res, '/api/librarian/chat/session/wrun_abc/stream');
    }
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(seen, [
    'http://librarian.internal:8080/eve/v1/session/wrun_abc/stream?startIndex=17',
    'http://librarian.internal:8080/eve/v1/session/wrun_abc/stream',
    'http://librarian.internal:8080/eve/v1/session/wrun_abc/stream',
    'http://librarian.internal:8080/eve/v1/session/wrun_abc/stream',
  ]);
});

test('voice-token: a declined or malformed grant fails safely without logging credentials', async t => {
  const original = globalThis.fetch;
  let response;
  t.mock.method(globalThis, 'fetch', (url, init) =>
    String(url).includes('api.deepgram.com') ? response : original(url, init));
  for (const status of [401, 200]) {
    response = Response.json({ detail: 'private provider response' }, { status });
    const result = await voice({ ip: '198.51.100.27', body: { turnstile: 'one-time-' + status } });
    assert.equal(result.status, 502);
    assert.equal(result.body.accessToken, undefined);
    assert.doesNotMatch(JSON.stringify([warnings, result.body]), /private provider response|test-deepgram-key|one-time-/);
  }
  assert.match(JSON.stringify(warnings), /401/);
});
