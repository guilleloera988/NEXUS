import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNUP_EMAIL_COOKIE } from '@/lib/server/auth-cookies';

/*
 * University sign-up link (migration 20261203000001): the actions and the sign-up wiring. The Supabase client and
 * the RPC layer are fakes; the database rules are covered in database.test.ts.
 */
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const signUps: { email: string; options: { data: Record<string, unknown>; emailRedirectTo: string } }[] = [];
const resends: { options: { emailRedirectTo: string } }[] = [];
const writes: { fn: string; payload: Record<string, unknown> }[] = [];
const jar = new Map<string, { value: string; options?: Record<string, unknown> }>();
let joinAnswer: Record<string, unknown> = { status: 'linked', university: 'Demo University' };

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), { digest: `NEXT_REDIRECT;replace;${url};307;` }); },
  unstable_rethrow: (error: unknown) => { if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error; },
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'skillpass.test', 'x-forwarded-proto': 'https' }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string, options?: Record<string, unknown>) => { jar.set(name, { value, options }); },
    delete: (name: string) => { jar.delete(name); },
  }),
}));
vi.mock('@/lib/i18n/server', () => ({ getLocale: async () => 'es' }));
vi.mock('@/lib/server/rate-limit', () => ({
  LIMITS: new Proxy({}, { get: () => ({ name: 'x', limit: 1, windowSeconds: 1 }) }),
  clientNetwork: async () => 'test', emailIdentity: (e: string) => e, limitAttempts: async () => undefined, recordAttempts: async () => undefined,
}));
vi.mock('@/lib/server/email', () => ({ scheduleEmailDispatch: () => undefined }));
vi.mock('@/lib/server/supabase', () => ({
  supabaseServer: async () => ({
    auth: {
      signUp: async (input: (typeof signUps)[number]) => { signUps.push(input); return { data: { session: null }, error: null }; },
      resend: async (input: (typeof resends)[number]) => { resends.push(input); return { error: null }; },
    },
  }),
}));
vi.mock('@/lib/server/backend', () => ({
  write: async (fn: string, payload: Record<string, unknown>) => { writes.push({ fn, payload }); return fn === 'sp_join_university' ? joinAnswer : {}; },
}));

const env = { ...process.env };
beforeEach(() => {
  signUps.length = 0; resends.length = 0; writes.length = 0; jar.clear();
  joinAnswer = { status: 'linked', university: 'Demo University' };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  process.env.NEXT_PUBLIC_APP_URL = 'https://skillpass.test';
  for (const key of ['LEGAL_ENTITY_NAME', 'LEGAL_ENTITY_ADDRESS', 'LEGAL_CONTACT_EMAIL', 'LEGAL_JURISDICTION']) delete process.env[key];
  vi.resetModules();
});
afterEach(() => { process.env = { ...env }; });

const form = (values: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(values)) fd.set(k, v); return fd; };
const account = { full_name: 'Ana Pruebas', email: 'ana@example.com', password: 'una-contraseña-larga', account_type: 'student' };
const nextOf = (url: string) => new URL(url).searchParams.get('next');

describe('sign-up from a university link', () => {
  it('brings the new account back to the link after it confirms its e-mail, and remembers it for a resend', async () => {
    const { signup, resendConfirmation } = await import('@/actions/auth');
    await expect(signup({ ok: false }, form({ ...account, join: TOKEN }))).rejects.toThrow('NEXT_REDIRECT:/signup/check-email');
    expect(nextOf(signUps[0].options.emailRedirectTo)).toBe(`/join/${TOKEN}`);
    expect(jar.get('sp_join')).toMatchObject({ value: TOKEN, options: { httpOnly: true, sameSite: 'lax', secure: true, maxAge: 604800 } });
    expect(jar.get(SIGNUP_EMAIL_COOKIE)?.value).toBe(account.email);
    await resendConfirmation({ ok: false }, new FormData());
    expect(nextOf(resends[0].options.emailRedirectTo)).toBe(`/join/${TOKEN}`);
  });

  it('works as before without a link, and ignores anything that is not a link token', async () => {
    const { signup, resendConfirmation } = await import('@/actions/auth');
    for (const join of ['', 'short', `${TOKEN}x`, '../../admin1234567890xx', 'https://evil.example/x']) {
      signUps.length = 0;
      await expect(signup({ ok: false }, form({ ...account, join }))).rejects.toThrow('NEXT_REDIRECT:/signup/check-email');
      expect(nextOf(signUps[0].options.emailRedirectTo), join).toBe('/onboarding');
    }
    expect(jar.has('sp_join')).toBe(false);
    await resendConfirmation({ ok: false }, new FormData());
    expect(nextOf(resends[0].options.emailRedirectTo)).toBe('/onboarding');
  });
});

describe('sign-up link actions', () => {
  it('joins with a valid token, says how it went and forgets the remembered link', async () => {
    jar.set('sp_join', { value: TOKEN });
    const { joinUniversity } = await import('@/actions/university');
    expect(await joinUniversity({ ok: false }, form({ token: TOKEN }))).toMatchObject({ ok: true, message: 'linked', data: { university: 'Demo University' } });
    expect(writes).toEqual([{ fn: 'sp_join_university', payload: { token: TOKEN } }]);
    expect(jar.has('sp_join')).toBe(false);
    joinAnswer = { status: 'pending', university: 'Demo University' };
    expect(await joinUniversity({ ok: false }, form({ token: TOKEN }))).toMatchObject({ ok: true, message: 'pending' });
    writes.length = 0;
    expect(await joinUniversity({ ok: false }, form({ token: 'nope' }))).toMatchObject({ ok: false, error: 'join_link_invalid' });
    expect(writes).toEqual([]);
  });

  it('creates, changes, replaces and turns off the link with only the allowed values', async () => {
    const { setJoinLink } = await import('@/actions/university');
    const org = '20000000-0000-4000-8000-000000000002';
    await setJoinLink({ ok: false }, form({ organization_id: org, action: 'save' }));
    await setJoinLink({ ok: false }, form({ organization_id: org, action: 'save', auto_approve: 'on', days: '7' }));
    await setJoinLink({ ok: false }, form({ organization_id: org, action: 'rotate', days: '7', auto_approve: 'on' }));
    await setJoinLink({ ok: false }, form({ organization_id: org, action: 'disable' }));
    expect(writes).toEqual([
      { fn: 'sp_set_university_join_link', payload: { organization_id: org, action: 'save', days: 30, auto_approve: false } },
      { fn: 'sp_set_university_join_link', payload: { organization_id: org, action: 'save', days: 7, auto_approve: true } },
      { fn: 'sp_set_university_join_link', payload: { organization_id: org, action: 'rotate' } },
      { fn: 'sp_set_university_join_link', payload: { organization_id: org, action: 'disable' } },
    ]);
    writes.length = 0;
    expect(await setJoinLink({ ok: false }, form({ organization_id: org, action: 'share' }))).toMatchObject({ ok: false, error: 'invalid_field', field: 'action' });
    expect(await setJoinLink({ ok: false }, form({ organization_id: org, action: 'save', days: '45' }))).toMatchObject({ ok: false, error: 'invalid_field', field: 'days' });
    expect(writes).toEqual([]);
  });
});
