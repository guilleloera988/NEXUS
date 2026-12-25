// Stand-in for a Supabase project, for e2e/first-days.spec.ts: an empty database with the real migrations (PGlite)
// behind the parts of Supabase the app calls. Row-level security, roles and every rule are PostgreSQL's own.
//   - Auth: sign-up with e-mail confirmation, password, refresh, recovery and TOTP factors (access tokens carry `aal`);
//   - PostgREST: POST /rest/v1/rpc/<function>, as `anon` or `authenticated` depending on the token;
//   - Storage: uploads to the `evidence` bucket and signed URLs, in memory.
// For the spec: GET /__mail (what Auth would have e-mailed), GET /__totp?email= (the code of somebody's authenticator
// app) and POST /__sql (the database as its owner, for what AINDEV does by hand: naming the first administrator).
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';

const port = Number(process.env.SUPABASE_LOCAL_PORT);
const SECRET = 'e2e-only';
const at = (path) => new URL(`../../supabase/${path}`, import.meta.url);

const db = new PGlite();
await db.exec(await readFile(at('demo-bootstrap.sql'), 'utf8'));
for (const file of (await readdir(at('migrations/'))).filter((f) => f.endsWith('.sql')).sort()) await db.exec(await readFile(at(`migrations/${file}`), 'utf8'));
// The catalog of competencies is reference data: production has it as well. Nothing else of the seed is loaded.
await db.exec(/insert into public\.competencies[\s\S]*?on conflict \(id\) do nothing;/.exec(await readFile(at('seed.sql'), 'utf8'))[0]);

const users = new Map();
const sessions = new Map();
const mails = [];
const files = new Map();
const byEmail = (email) => [...users.values()].find((u) => u.email === String(email).toLowerCase());
const now = () => Math.floor(Date.now() / 1000);

/* ---------------------------------------------------------------- tokens */
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const signature = (text) => createHmac('sha256', SECRET).update(text).digest('base64url');
function accessToken(user, aal, sessionId) {
  const text = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', aal, session_id: sessionId, iat: now(), exp: now() + 3600, user_metadata: user.data, app_metadata: {},
    amr: [{ method: 'password', timestamp: now() }, ...(aal === 'aal2' ? [{ method: 'totp', timestamp: now() }] : [])],
  })}`;
  return `${text}.${signature(text)}`;
}
function claimsOf(req) {
  const [head, body, mark] = (req.headers.authorization ?? '').replace(/^Bearer /, '').split('.');
  if (!mark || signature(`${head}.${body}`) !== mark) return null;
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  return claims.exp > now() ? claims : null;
}
const userBody = (u) => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.confirmed, user_metadata: u.data, app_metadata: { provider: 'email' },
  identities: [{ provider: 'email' }], factors: u.factors.map((f) => ({ ...f, secret: undefined })), created_at: u.created, updated_at: u.created,
});
function openSession(user, aal = 'aal1', sessionId = randomUUID()) {
  const refresh = randomBytes(12).toString('hex');
  sessions.set(refresh, { user, aal, sessionId });
  return { access_token: accessToken(user, aal, sessionId), token_type: 'bearer', expires_in: 3600, expires_at: now() + 3600, refresh_token: refresh, user: userBody(user) };
}

/* ---------------------------------------------------------------- TOTP (RFC 6238) */
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newSecret = () => Array.from(randomBytes(32), (b) => BASE32[b % 32]).join('');
function totp(secret, when = Date.now()) {
  const bits = Array.from(secret, (c) => BASE32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(when / 30_000)));
  const hash = createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/* ---------------------------------------------------------------- database */
/** Runs a function as Supabase does: the role and the claims of the caller, for this transaction only. */
const rpc = (claims, name, args) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify(claims ?? { role: 'anon' }), claims?.sub ?? '']);
  await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`);
  const names = Object.keys(args);
  const { rows } = await tx.query(`select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as result`, names.map((n) => (typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n])));
  return rows[0].result;
});
const mail = (type, user) => { mails.push({ type, to: user.email, token_hash: randomBytes(16).toString('hex'), used: false }); };

/* ---------------------------------------------------------------- routes: "METHOD /path" → answer */
const refuse = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });
const ok = (body = {}) => ({ status: 200, body });
const routes = [
  ['GET /__ready', () => ok({ ok: true })],
  ['GET /__mail', () => ok(mails)],
  ['GET /__totp', ({ url }) => ok({ code: totp(byEmail(url.searchParams.get('email')).factors.at(-1).secret) })],
  ['POST /__sql', async ({ json }) => ok((await db.query(json.sql, json.params ?? [])).rows)],

  ['POST /auth/v1/signup', async ({ json }) => {
    if (byEmail(json.email)) return ok({ id: randomUUID(), email: json.email, identities: [] });
    const user = { id: randomUUID(), email: json.email.toLowerCase(), password: json.password, data: json.data ?? {}, factors: [], confirmed: null, created: new Date().toISOString() };
    await db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, null, $3)', [user.id, user.email, JSON.stringify(user.data)]);
    users.set(user.id, user);
    mail('email', user);
    return ok(userBody(user));
  }],
  ['POST /auth/v1/token', ({ url, json }) => {
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const known = sessions.get(json.refresh_token);
      return known ? ok(openSession(known.user, known.aal, known.sessionId)) : refuse(400, 'refresh_token_not_found', 'Invalid Refresh Token');
    }
    const user = byEmail(json.email);
    if (user?.password !== json.password) return refuse(400, 'invalid_credentials', 'Invalid login credentials');
    return user.confirmed ? ok(openSession(user)) : refuse(400, 'email_not_confirmed', 'Email not confirmed');
  }],
  ['POST /auth/v1/verify', async ({ json }) => {
    const sent = mails.find((m) => m.token_hash === json.token_hash && !m.used);
    if (!sent) return refuse(403, 'otp_expired', 'Email link is invalid or has expired');
    sent.used = true;
    const user = byEmail(sent.to);
    user.confirmed ??= new Date().toISOString();
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [user.id]);
    return ok(openSession(user));
  }],
  [/^POST \/auth\/v1\/(recover|resend)$/, ({ json, match }) => {
    const user = byEmail(json.email);
    if (user) mail(match[1] === 'recover' ? 'recovery' : 'email', user);
    return ok();
  }],
  ['POST /auth/v1/logout', () => ({ status: 204 })],
  ['GET /auth/v1/user', ({ me }) => (me ? ok(userBody(me)) : refuse(401, 'no_authorization', 'missing session'))],
  ['PUT /auth/v1/user', ({ me, json }) => { me.password = json.password ?? me.password; return ok(userBody(me)); }],
  ['POST /auth/v1/factors', ({ me, json }) => {
    const factor = { id: randomUUID(), friendly_name: json.friendly_name, factor_type: 'totp', status: 'unverified', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), secret: newSecret() };
    me.factors.push(factor);
    return ok({ id: factor.id, type: 'totp', friendly_name: factor.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: factor.secret, uri: `otpauth://totp/SkillPass:${me.email}?secret=${factor.secret}` } });
  }],
  [/^POST \/auth\/v1\/factors\/[^/]+\/challenge$/, () => ok({ id: randomUUID(), type: 'totp', expires_at: now() + 300 })],
  [/^POST \/auth\/v1\/factors\/([^/]+)\/verify$/, ({ me, claims, json, match }) => {
    const factor = me.factors.find((f) => f.id === match[1]);
    if (![0, -30_000, 30_000].some((d) => totp(factor.secret, Date.now() + d) === json.code)) return refuse(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
    factor.status = 'verified';
    return ok(openSession(me, 'aal2', claims.session_id));
  }],
  [/^DELETE \/auth\/v1\/factors\/([^/]+)$/, ({ me, match }) => { me.factors = me.factors.filter((f) => f.id !== match[1]); return ok({ id: match[1] }); }],

  [/^POST \/rest\/v1\/rpc\/(sp_\w+)$/, async ({ claims, json, match }) => {
    try {
      return ok(await rpc(claims, match[1], json));
    } catch (error) {
      return { status: 400, body: { code: error.code ?? 'P0001', message: error.message, details: error.detail ?? null, hint: error.hint ?? null } };
    }
  }],
  [/^POST \/storage\/v1\/object\/evidence\/(.+)$/, ({ raw, req, match }) => { files.set(match[1], { bytes: raw, type: req.headers['content-type'] }); return ok({ Id: randomUUID(), Key: `evidence/${match[1]}` }); }],
  [/^POST \/storage\/v1\/object\/sign\/evidence\/(.+)$/, ({ match }) => ok({ signedURL: `/object/sign/evidence/${match[1]}?token=e2e` })],
  [/^GET \/storage\/v1\/object\/sign\/evidence\/(.+)$/, ({ match }) => ({ status: 200, file: files.get(match[1]) })],
  ['DELETE /storage/v1/object/evidence', ({ json }) => { for (const path of json.prefixes ?? []) files.delete(path); return ok([]); }],
];

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://supabase-local');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const json = /json/.test(req.headers['content-type'] ?? '') && raw.length > 0 ? JSON.parse(raw.toString('utf8')) : {};
  const claims = claimsOf(req);
  const asked = `${req.method} ${url.pathname}`;
  let answer = refuse(404, 'not_found', `the e2e stand-in does not answer ${asked}`);
  for (const [route, handler] of routes) {
    const match = typeof route === 'string' ? route === asked && [asked] : route.exec(asked);
    if (!match) continue;
    answer = await Promise.resolve(handler({ req, url, raw, json, claims, me: claims && users.get(claims.sub), match })).catch((error) => refuse(500, 'unexpected', error.message));
    break;
  }
  if (answer.file) return res.writeHead(200, { 'content-type': answer.file.type ?? 'application/octet-stream' }).end(answer.file.bytes);
  res.writeHead(answer.status, { 'content-type': 'application/json' }).end(answer.body === undefined ? undefined : JSON.stringify(answer.body));
}).listen(port, '127.0.0.1');
