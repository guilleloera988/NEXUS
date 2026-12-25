import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNUP_EMAIL_COOKIE } from '@/lib/server/auth-cookies';
import type { AttemptCheck } from '@/lib/server/rate-limit';

/*
 * CAPTCHA (Cloudflare Turnstile) on every form that reaches Supabase Auth: sign-in, sign-up, resending the
 * confirmation, password recovery and the password check before deleting an account. The browser puts the token in
 * `captcha_token`; the actions pass it to Supabase, which verifies it. Off until TURNSTILE_SITE_KEY is set.
 * The Supabase client and the RPC layer are fakes.
 */
type Call = { method: string; args: unknown[] };
type AuthError = { status?: number; code?: string; message: string };
let calls: Call[] = [];
let answer: AuthError | null = null;
let attempts: AttemptCheck[] = [];
let recorded: AttemptCheck[] = [];
let reported: string[] = [];
const jar = new Map<string, string>();

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), { digest: `NEXT_REDIRECT;replace;${url};307;` }); },
  unstable_rethrow: (error: unknown) => { if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error; },
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'skillpass.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': '198.51.100.7' }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => { jar.set(name, value); },
    delete: (name: string) => { jar.delete(name); },
  }),
}));
vi.mock('@/lib/i18n/server', () => ({ getLocale: async () => 'es' }));
vi.mock('@/lib/server/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/rate-limit')>()),
  limitAttempts: async (checks: AttemptCheck[]) => { attempts.push(...checks); },
  recordAttempts: async (checks: AttemptCheck[]) => { recorded.push(...checks); },
}));
vi.mock('@/lib/server/email', () => ({ scheduleEmailDispatch: () => undefined }));
vi.mock('@/lib/server/error-log', () => ({ currentRequestContext: async () => ({}), reportError: (error: Error) => { reported.push(error.message); } }));
const auth = (method: string, result: () => unknown) => async (...args: unknown[]) => {
  calls.push({ method, args });
  return { ...(result() as object), error: answer };
};
vi.mock('@/lib/server/supabase', () => ({
  supabaseServer: async () => ({
    auth: {
      signInWithPassword: auth('signInWithPassword', () => ({ data: {} })),
      signUp: auth('signUp', () => ({ data: { session: null } })),
      resend: auth('resend', () => ({ data: {} })),
      resetPasswordForEmail: auth('resetPasswordForEmail', () => ({ data: {} })),
      signOut: async () => ({ error: null }),
    },
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
  }),
}));
vi.mock('@/lib/server/backend', () => ({
  requireSession: async () => ({ mode: 'supabase', userId: '00000000-0000-4000-8000-000000000001', email: 'ana@example.com' }),
  read: async () => ({ draft_files: [] }),
  write: async () => ({}),
}));

const SITE_KEY = '1x00000000000000000000AA';
const env = { ...process.env };
beforeEach(() => {
  calls = []; answer = null; attempts = []; recorded = []; reported = []; jar.clear();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  process.env.NEXT_PUBLIC_APP_URL = 'https://skillpass.test';
  for (const key of ['TURNSTILE_SITE_KEY', 'LEGAL_ENTITY_NAME', 'LEGAL_ENTITY_ADDRESS', 'LEGAL_CONTACT_EMAIL', 'LEGAL_JURISDICTION']) delete process.env[key];
  vi.resetModules();
});
afterEach(() => { process.env = { ...env }; });

const form = (values: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(values)) fd.set(k, v); return fd; };
const account = { full_name: 'Ana Pruebas', email: 'ana@example.com', password: 'una-contraseña-larga', account_type: 'student' };

/** Runs each form's action with the given extra fields; returns what it answered (a redirect counts as success). */
async function submitAll(extra: Record<string, string>) {
  const actions = await import('@/actions/auth');
  jar.set(SIGNUP_EMAIL_COOKIE, 'ana@example.com');
  const run = async (name: string, go: () => Promise<unknown>) => {
    try {
      return [name, await go()] as const;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) return [name, { ok: true, redirect: error.message.slice(14) }] as const;
      throw error;
    }
  };
  return Object.fromEntries([
    await run('login', () => actions.login({ ok: false }, form({ email: 'ana@example.com', password: 'una-contraseña-larga', ...extra }))),
    await run('signup', () => actions.signup({ ok: false }, form({ ...account, ...extra }))),
    await run('resend', () => actions.resendConfirmation({ ok: false }, form(extra))),
    await run('forgot', () => actions.forgotPassword({ ok: false }, form({ email: 'ana@example.com', ...extra }))),
    await run('delete', () => actions.deleteMyAccount({ ok: false }, form({ password: 'una-contraseña-larga', confirm: 'on', ...extra }))),
  ]) as Record<string, { ok: boolean; error?: string; redirect?: string }>;
}

/** The token each Supabase Auth call carried, wherever that call takes it. */
const tokens = () => calls.map(({ method, args }) => {
  const options = (method === 'resetPasswordForEmail' ? args[1] : (args[0] as { options?: unknown }).options) as { captchaToken?: string } | undefined;
  return [method, options?.captchaToken];
});

describe('CAPTCHA off (no TURNSTILE_SITE_KEY)', () => {
  it('changes nothing: no token is asked for or sent', async () => {
    const results = await submitAll({});
    expect(Object.values(results).every((r) => r.ok)).toBe(true);
    expect(tokens()).toEqual([
      ['signInWithPassword', undefined], ['signUp', undefined], ['resend', undefined], ['resetPasswordForEmail', undefined], ['signInWithPassword', undefined],
    ]);
  });

  it('ignores a malformed site key instead of putting it in the page', async () => {
    process.env.TURNSTILE_SITE_KEY = `x"; script-src *`;
    const { captchaSiteKey } = await import('@/lib/server/env');
    expect(captchaSiteKey()).toBeNull();
  });
});

describe('CAPTCHA on (TURNSTILE_SITE_KEY set)', () => {
  beforeEach(() => { process.env.TURNSTILE_SITE_KEY = SITE_KEY; });

  it('passes the token to Supabase Auth from every form that reaches it', async () => {
    const results = await submitAll({ captcha_token: 'turnstile-token' });
    expect(results).toMatchObject({
      login: { redirect: '/dashboard' }, signup: { redirect: '/signup/check-email' }, resend: { ok: true },
      forgot: { ok: true }, delete: { redirect: '/login?notice=account_deleted' },
    });
    expect(tokens()).toEqual([
      ['signInWithPassword', 'turnstile-token'], ['signUp', 'turnstile-token'], ['resend', 'turnstile-token'],
      ['resetPasswordForEmail', 'turnstile-token'], ['signInWithPassword', 'turnstile-token'],
    ]);
  });

  it('never reaches Supabase without a token, while still counting the attempt', async () => {
    const missing: Record<string, string>[] = [{}, { captcha_token: '   ' }, { captcha_token: 'x'.repeat(5000) }];
    for (const extra of missing) {
      calls = []; attempts = [];
      const results = await submitAll(extra);
      for (const [name, result] of Object.entries(results)) expect(result, name).toMatchObject({ ok: false, error: 'captcha_required' });
      expect(calls).toEqual([]);
      expect(attempts.length).toBeGreaterThan(0);
    }
  });

  it('says the check failed when Supabase refuses the token, and never blames the password or the account', async () => {
    answer = { status: 400, code: 'captcha_failed', message: 'captcha protection: request disallowed (timeout-or-duplicate)' };
    const results = await submitAll({ captcha_token: 'spent-token' });
    for (const [name, result] of Object.entries(results)) expect(result, name).toMatchObject({ ok: false, error: 'captcha_failed' });
    expect(recorded).toEqual([]);
  });

  it('keeps the other answers as before', async () => {
    const actions = await import('@/actions/auth');
    answer = { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' };
    expect(await actions.login({ ok: false }, form({ email: 'ana@example.com', password: 'otra-contraseña', captcha_token: 't' })))
      .toMatchObject({ ok: false, error: 'invalid_credentials' });
    expect(recorded.map((check) => check.rule.name)).toEqual(['login-fail']);
    expect(await actions.deleteMyAccount({ ok: false }, form({ password: 'otra-contraseña', confirm: 'on', captcha_token: 't' })))
      .toMatchObject({ ok: false, error: 'wrong_password', field: 'password' });
    answer = { status: 429, code: 'over_request_rate_limit', message: 'Request rate limit reached' };
    expect(await actions.deleteMyAccount({ ok: false }, form({ password: 'una-contraseña-larga', confirm: 'on', captcha_token: 't' })))
      .toMatchObject({ ok: false, error: 'rate_limited' });
    // Recovery answers the same whether or not the account exists.
    answer = { status: 400, code: 'user_not_found', message: 'User not found' };
    expect(await actions.forgotPassword({ ok: false }, form({ email: 'nadie@example.com', captcha_token: 't' }))).toMatchObject({ ok: true, message: 'linkSent' });
    expect(reported).toEqual([]);
  });

  it('an e-mail that Supabase cannot send reaches the error log, and recovery still answers the same', async () => {
    const actions = await import('@/actions/auth');
    const forgot = () => actions.forgotPassword({ ok: false }, form({ email: 'ana@example.com', captcha_token: 't' }));
    answer = { status: 500, code: 'unexpected_failure', message: 'Error sending recovery email' };
    expect(await forgot()).toMatchObject({ ok: true, message: 'linkSent' });
    answer = { status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' };
    expect(await forgot()).toMatchObject({ ok: true, message: 'linkSent' });
    expect(reported).toEqual(['Supabase Auth could not send the recovery e-mail: Error sending recovery email', 'Supabase Auth could not send the recovery e-mail: email rate limit exceeded']);
    // Asking twice within a minute is not a failure of the service.
    reported = [];
    answer = { status: 429, code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 41 seconds.' };
    expect(await forgot()).toMatchObject({ ok: true, message: 'linkSent' });
    expect(reported).toEqual([]);
    answer = { status: 500, code: 'unexpected_failure', message: 'Error sending confirmation email' };
    expect(await actions.signup({ ok: false }, form({ ...account, captcha_token: 't' }))).toMatchObject({ ok: false, error: 'email_send_failed' });
    jar.set(SIGNUP_EMAIL_COOKIE, 'ana@example.com');
    expect(await actions.resendConfirmation({ ok: false }, form({ captcha_token: 't' }))).toMatchObject({ ok: false, error: 'email_send_failed_resend' });
    expect(reported).toEqual(['Supabase Auth could not send the sign-up e-mail: Error sending confirmation email', 'Supabase Auth could not send the confirmation e-mail: Error sending confirmation email']);
  });
});
