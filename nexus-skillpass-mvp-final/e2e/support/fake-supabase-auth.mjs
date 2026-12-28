// Stand-in for Supabase in e2e/captcha.spec.ts. It answers the Auth calls the sign-in, sign-up, resend and recovery
// forms make, and the health check's database ping. Like Supabase Auth with CAPTCHA protection on, it refuses an
// Auth call without a CAPTCHA token or with one it has already seen (Turnstile tokens work once). Every call is
// recorded; GET /__calls lists them for the spec.
import { createServer } from 'node:http';

const port = Number(process.env.FAKE_SUPABASE_PORT);
const AUTH = new Set(['/auth/v1/token', '/auth/v1/signup', '/auth/v1/resend', '/auth/v1/recover']);
const spent = new Set();
const calls = [];

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
// Supabase Auth's error body (without the API-version header, the code goes in error_code).
const refuse = (res, code, msg) => send(res, 400, { code: 400, error_code: code, msg });

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://fake-supabase');
  if (req.method === 'GET' && url.pathname === '/__calls') return send(res, 200, calls);
  if (req.method === 'GET' && url.pathname === '/__ready') return send(res, 200, { ok: true });
  const body = req.method === 'POST' ? await readJson(req) : {};
  // GET /api/health asks the database whether it is up.
  if (req.method === 'POST' && url.pathname === '/rest/v1/rpc/sp_health') return send(res, 200, { ok: true });
  if (req.method !== 'POST' || !AUTH.has(url.pathname)) {
    calls.push({ path: url.pathname, unexpected: true });
    return send(res, 404, { code: 404, error_code: 'not_found', msg: 'not handled by the e2e stand-in' });
  }

  const token = body.gotrue_meta_security?.captcha_token ?? null;
  calls.push({ path: url.pathname, grant: url.searchParams.get('grant_type'), email: body.email ?? null, token });
  if (!token) return refuse(res, 'captcha_failed', 'captcha protection: request disallowed (no captcha response)');
  if (spent.has(token)) return refuse(res, 'captcha_failed', 'captcha protection: request disallowed (timeout-or-duplicate)');
  spent.add(token);

  if (url.pathname === '/auth/v1/token') {
    // Addresses starting with "pending." belong to accounts that never confirmed their e-mail.
    if (String(body.email).startsWith('pending.')) return refuse(res, 'email_not_confirmed', 'Email not confirmed');
    return refuse(res, 'invalid_credentials', 'Invalid login credentials');
  }
  if (url.pathname === '/auth/v1/signup') {
    // E-mail confirmation on: a user and no session.
    return send(res, 200, {
      id: crypto.randomUUID(), aud: 'authenticated', role: '', email: body.email, user_metadata: body.data ?? {},
      app_metadata: { provider: 'email' }, identities: [{}], created_at: new Date().toISOString(),
    });
  }
  return send(res, 200, {});
}).listen(port, '127.0.0.1');
