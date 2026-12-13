import { clientIp, HUMAN_CHECK_FAILED, verifyTurnstile } from '../turnstile/verify.mjs';

// Enquiries and waitlist registrations are verified here, then forwarded to the
// "Acuity Institute — Updates & Enquiries" n8n workflow with its shared header.
const webhook = process.env.ENQUIRY_WEBHOOK_URL || 'https://n8n-production-f93d.up.railway.app/webhook/acuity-contact';
const origins = new Set((process.env.ENQUIRY_ALLOWED_ORIGINS || 'https://acuity.institute,https://www.acuity.institute').split(',').map(value => value.trim()));
const maximumBody = 16 * 1024;
const fallback = 'Something went wrong. Please retry, or email hello@acuity.institute.';

function reply(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= maximumBody) chunks.push(chunk);
      else reject(Object.assign(new Error('Your message is too long to send.'), { status: 413 }));
    });
    req.on('end', () => {
      if (size > maximumBody) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('The form could not be read.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

export async function handleEnquiry(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { message: 'Use the Acuity enquiry form to submit.' });
  if (!origins.has(req.headers.origin) || req.headers['content-type']?.split(';')[0] !== 'application/json') {
    return reply(res, 403, { message: 'Use the Acuity enquiry form to submit.' });
  }
  let input;
  try { input = await readJson(req); }
  catch (error) { return reply(res, error.status || 400, { message: error.status ? error.message : 'The form could not be read.' }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply(res, 400, { message: 'The form could not be read.' });

  const { turnstile, ...payload } = input;
  const action = payload.registration_type === 'acuity-agent-waitlist' ? 'agent_waitlist' : 'enquiry';
  if (!(await verifyTurnstile(turnstile, action, clientIp(req)))) return reply(res, 403, { message: HUMAN_CHECK_FAILED });

  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (process.env.ENQUIRY_WEBHOOK_TOKEN) headers['X-Acuity-Contact-Token'] = process.env.ENQUIRY_WEBHOOK_TOKEN;
    const upstream = await fetch(webhook, {
      method: 'POST', headers, body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(20_000),
    });
    const body = await upstream.json().catch(() => null);
    if ([200, 201, 400].includes(upstream.status)) {
      return reply(res, upstream.status, body && typeof body === 'object' && !Array.isArray(body) ? body : {});
    }
  } catch {
    // Keep upstream errors and submission content out of the response and logs.
  }
  return reply(res, 502, { message: fallback });
}
