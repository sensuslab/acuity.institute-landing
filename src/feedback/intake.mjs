import { createPublicKey, verify } from 'node:crypto';
import { clientIp, HUMAN_CHECK_FAILED, verifyTurnstile } from '../turnstile/verify.mjs';

const intakeURL = process.env.FEEDBACK_WEBHOOK_URL;
const intakeKey = process.env.FEEDBACK_WEBHOOK_TOKEN;
const origins = new Set((process.env.FEEDBACK_ALLOWED_ORIGINS || 'https://acuity.institute').split(',').map(value => value.trim()));
const inFlight = new Map();
const maximumBody = 96 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const replyText = 'I’d like to be contacted back';

class FeedbackError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function verifyMemberProof(proof, publicKey, now = Date.now()) {
  if (typeof proof !== 'string' || !/^[\w-]{10,680}\.[\w-]{86}$/.test(proof) || !publicKey) return null;
  try {
    const [claims, signature] = proof.split('.');
    const key = createPublicKey(publicKey.replaceAll('\\n', '\n'));
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(claims), key, Buffer.from(signature, 'base64url'))) return null;
    const data = JSON.parse(Buffer.from(claims, 'base64url').toString());
    const current = Math.floor(now / 1000);
    if (data.aud !== 'acuity-feedback' || data.v !== 1 || typeof data.nonce !== 'string' || !uuid.test(data.nonce)
      || !Number.isInteger(data.exp) || data.exp <= current || data.exp > current + 7200
      || (data.build !== undefined && (typeof data.build !== 'string' || !/^[a-z\d][a-z\d._-]{0,39}$/i.test(data.build)))) return null;
    return { reference: data.nonce, build: data.build };
  } catch {
    return null;
  }
}

function result(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(payload));
}

function object(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= maximumBody) chunks.push(chunk);
      else reject(new FeedbackError(413, 'Your feedback is too long to send.'));
    });
    req.on('end', () => {
      if (size > maximumBody) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new FeedbackError(400, 'The form could not be read.')); }
    });
    req.on('error', reject);
  });
}

function checkAnswer(question, submitted) {
  if (question.kind === 'many') {
    return Array.isArray(submitted) && submitted.length <= question.options.length
      && new Set(submitted).size === submitted.length && submitted.every(value => question.options.includes(value))
      ? submitted : undefined;
  }
  if (typeof submitted !== 'string') return undefined;
  const value = submitted.trim();
  if (question.options) return question.options.includes(value) ? value : undefined;
  if (question.kind === 'email') return value.length <= 254 && email.test(value) ? value : undefined;
  if (question.kind === 'text') return value.length <= (question.id === 'name' ? 120 : 1200) ? value : undefined;
  return undefined;
}

export async function buildFeedback(input, member, now = new Date()) {
  const { areas, getQuestions, outcomes } = await import('../../node_modules/.cache/acuity-feedback-questions.mjs');
  const invalid = () => new FeedbackError(400, 'Please check your answers and try again.');
  if (!object(input.answers) || !Array.isArray(input.preselected) || input.preselected.length > 1
    || !input.preselected.every(area => typeof area === 'string' && Object.hasOwn(areas, area))
    || typeof input.reference !== 'string' || !uuid.test(input.reference) || Object.keys(input.answers).length > 150) throw invalid();

  // Branch only on safe input. Evaluate again as we walk to discard stale hidden answers.
  const preselected = member ? [] : input.preselected;
  const answers = Object.create(null);
  const details = [];
  const visited = new Set();
  for (let position = 0; ;) {
    const question = getQuestions(answers, Boolean(member), preselected)[position++];
    if (!question || question.kind === 'review') break;
    if (visited.has(question.id)) throw invalid();
    visited.add(question.id);
    const raw = Object.hasOwn(input.answers, question.id) ? input.answers[question.id] : undefined;
    const answer = checkAnswer(question, raw);
    if ((question.required && !answer?.length) || (raw !== undefined && answer === undefined)) throw invalid();
    if (!answer?.length) continue;
    answers[question.id] = answer;
    if (!['path', 'areas', 'reply', 'email', 'name'].includes(question.id)) {
      details.push({ section: question.section, question: question.title, answer: Array.isArray(answer) ? answer.join(', ') : answer });
    }
  }
  if (!answers.reply) throw invalid();

  const requested = answers.reply === replyText;
  const selected = answers.areas || [];
  const completion = answers['platform.outcome'] || (selected.length === 1 ? answers[`${selected[0]}.outcome`] : undefined);
  const ease = answers['platform.ease'] || (selected.length === 1 ? answers[`${selected[0]}.ease`] : undefined);
  const blocked = answers['platform.outcome'] === 'Blocked' || selected.some(area =>
    answers[`${area}.outcome`] === 'Blocked' || answers[`${area}.experience`] === 'Tried to access it but couldn’t');
  const ref = member?.reference || input.reference;
  const propertyText = content => ({ rich_text: content ? [{ text: { content } }] : [] });
  const select = name => ({ select: name ? { name } : null });
  const rating = value => ({ number: /^[1-5]$/.test(value || '') ? Number(value) : null });
  const kind = member ? 'Member evaluation' : selected.length ? 'Product feedback' : 'General comment';
  const page = {
    properties: {
      Submission: { title: [{ text: { content: `${kind} · ${ref.slice(0, 8)}` } }] },
      Reference: propertyText(ref),
      Received: { date: { start: now.toISOString().slice(0, 10) } },
      Channel: select(member ? 'Verified member' : 'Public'),
      Areas: { multi_select: [...(member ? ['one'] : []), ...selected].map(area => ({ name: areas[area].name })) },
      Kind: select(kind),
      Blocked: { checkbox: blocked },
      Completion: select(['Unaided', 'With help', 'Partial', 'Blocked', 'Unattempted'][outcomes.indexOf(completion)]),
      Ease: rating(ease),
      'Platform value': rating(answers['platform.value'] || answers['one.quality']),
      Build: propertyText(member?.build),
      'Reply requested': { checkbox: requested },
      ...(requested ? { 'Reply email': { email: answers.email }, 'Reply name': propertyText(answers.name) } : {}),
      Status: select('New'),
    },
    children: details.map(({ section, question, answer }) => ({
      type: 'paragraph',
      paragraph: { rich_text: [{ text: { content: `${section} · ${question}\n` }, annotations: { bold: true } }, { text: { content: answer } }] },
    })),
  };
  return { reference: ref, page };
}

async function deliver(submission) {
  const response = await fetch(intakeURL, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${intakeKey}` },
    body: JSON.stringify(submission), signal: AbortSignal.timeout(23_000),
  });
  const body = await response.json();
  if (!response.ok || body.reference !== submission.reference || body.ok !== true) throw new Error('Feedback delivery not confirmed');
}

export async function handleFeedback(req, res) {
  if (req.method !== 'POST') return result(res, 405, { message: 'Use the Acuity feedback form to submit.' });
  if (!origins.has(req.headers.origin) || req.headers['content-type']?.split(';')[0] !== 'application/json') {
    return result(res, 403, { message: 'Use the Acuity feedback form to submit.' });
  }
  if (!intakeURL || !intakeKey) return result(res, 503, { message: 'Feedback is temporarily unavailable. Please try again later.' });
  try {
    const input = await readJson(req);
    if (!object(input)) throw new FeedbackError(400, 'The form could not be read.');
    const member = input.proof === undefined ? null : verifyMemberProof(input.proof, process.env.FEEDBACK_MEMBER_PUBLIC_KEY);
    if (input.proof !== undefined && !member) {
      throw new FeedbackError(403, 'Your membership verification is missing or has expired. Open a fresh evaluation from the Acuity.One portal.');
    }
    // Verified Acuity.One members are already proven; public feedback needs a fresh human check.
    if (!member && !(await verifyTurnstile(input.turnstile, 'feedback', clientIp(req)))) throw new FeedbackError(403, HUMAN_CHECK_FAILED);
    const submission = await buildFeedback(input, member);
    if (!inFlight.has(submission.reference)) {
      if (inFlight.size >= 20) throw new FeedbackError(503, 'Feedback is busy. Please try again shortly.');
      inFlight.set(submission.reference, deliver(submission).finally(() => inFlight.delete(submission.reference)));
    }
    await inFlight.get(submission.reference);
    result(res, 201, { reference: submission.reference });
  } catch (error) {
    const known = error instanceof FeedbackError;
    result(res, known ? error.status : 502, { message: known ? error.message : 'We couldn’t confirm receipt. Your answers are still here. Please try again.' });
  }
}
