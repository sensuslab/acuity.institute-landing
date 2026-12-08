import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { test, before } from 'node:test';
import { build } from 'esbuild';
import { buildFeedback, verifyMemberProof } from '../src/feedback/intake.mjs';

before(() => build({ entryPoints: ['src/feedback/questions.ts'], outfile: 'node_modules/.cache/acuity-feedback-questions.mjs', bundle: true, platform: 'node', format: 'esm' }));

const anonymous = 'Keep my feedback anonymous';
const wantsReply = 'I’d like to be contacted back';
const general = () => ({ reference: randomUUID(), preselected: [], answers: { path: 'A general comment', comment: 'Synthetic review', reply: anonymous } });

function memberProof({ expiry, nonce, key }) {
  const claims = Buffer.from(JSON.stringify({ aud: 'acuity-feedback', v: 1, nonce, exp: expiry, build: 'abcd1234' })).toString('base64url');
  return `${claims}.${sign(null, Buffer.from(claims), key).toString('base64url')}`;
}

test('general feedback drops unsolicited contact fields and hidden branches', async () => {
  const input = general();
  Object.assign(input.answers, { email: 'undesired@example.test', name: 'Undesired', 'library.detail': 'Hidden detail', 'platform.value': '5' });
  const result = await buildFeedback(input, null);
  assert.equal(result.page.properties.Channel.select.name, 'Public');
  assert.equal(result.page.properties['Reply requested'].checkbox, false);
  assert.equal(result.page.properties['Platform value'].number, null);
  assert.equal(result.page.children.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /undesired|hidden detail/i);
  assert.equal(result.reference, input.reference);
});

test('reply permission requires a reply email and carries only contact fields chosen by the respondent', async () => {
  const input = general();
  input.answers.reply = wantsReply;
  await assert.rejects(buildFeedback(input, null), { status: 400 });
  input.answers.email = 'reply@example.test';
  const result = await buildFeedback(input, null);
  assert.equal(result.page.properties['Reply email'].email, 'reply@example.test');
  assert.equal(result.page.properties['Reply requested'].checkbox, true);
});

test('library preview and access reports are stored without hands-on ratings', async () => {
  const input = { reference: randomUUID(), preselected: ['library'], answers: {
    areas: ['library', 'search'],
    'library.experience': 'Tried to access it but couldn’t', 'library.access': 'Synthetic blocked step',
    'library.outcome': 'Completed unaided', 'library.ease': '5',
    'search.experience': 'Saw a description or demo only', 'search.preview': 'Synthetic concept trial', reply: anonymous,
  } };
  const result = await buildFeedback(input, null);
  assert.equal(result.page.properties.Blocked.checkbox, true);
  assert.equal(result.page.properties.Ease.number, null);
  assert.deepEqual(result.page.properties.Areas.multi_select.map(({ name }) => name), ['Library', 'Acuity.Search']);
  assert.doesNotMatch(JSON.stringify(result), /Completed unaided/);
});

test('only a signed and unexpired member proof verifies, and the proof never enters the response record', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const nonce = randomUUID();
  const proof = memberProof({ expiry, nonce, key: privateKey });
  const verified = verifyMemberProof(proof, pem);
  assert.deepEqual(verified, { reference: nonce, build: 'abcd1234' });
  assert.equal(verifyMemberProof(proof, pem, expiry * 1000), null);
  assert.equal(verifyMemberProof(proof.replace(/^[\w-]/, match => match === 'a' ? 'b' : 'a'), pem), null);
  const input = { reference: randomUUID(), proof, preselected: [], answers: {
    'platform.task': 'Compare two synthetic sources', 'platform.taskType': 'Tester instructions',
    'platform.outcome': 'Completed unaided', 'platform.ease': '4', 'platform.handoff': 'No', 'platform.value': '5', reply: anonymous,
  } };
  const result = await buildFeedback(input, verified);
  assert.equal(result.reference, nonce);
  assert.equal(result.page.properties.Channel.select.name, 'Verified member');
  assert.equal(result.page.properties['Platform value'].number, 5);
  assert.equal(result.page.properties.Completion.select.name, 'Unaided');
  assert.doesNotMatch(JSON.stringify(result), new RegExp(proof.replace('.', '\\.')));
});
