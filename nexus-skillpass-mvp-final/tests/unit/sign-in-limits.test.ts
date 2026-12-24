import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { AttemptCheck } from '@/lib/server/rate-limit';

/*
 * Attempt limits at the two sign-in doors: the demo entry and the account sign-in. Supabase Auth also limits
 * sign-ins per address, and it sees the app's server, shared by every visitor: its refusal is a busy moment,
 * not a wrong password, so it never counts against the account. The Supabase client is a fake.
 */
let attempts: AttemptCheck[] = [];
let recorded: AttemptCheck[] = [];
let signIn: { error: { status?: number; code?: string; message: string } | null } = { error: null };
let signIns = 0;
let calls: string[] = [];
/** What the database says to sp_demo_restart: by default, that this project does not have it. */
const missing = { code: 'PGRST202', message: 'Could not find the function' };
let refusal: { code: string; message: string } = missing;
let reported: string[] = [];

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), { digest: `NEXT_REDIRECT;replace;${url};307;` }); },
  unstable_rethrow: (error: unknown) => { if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error; },
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'skillpass.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': '198.51.100.7' }),
  cookies: async () => ({ set: () => undefined, get: () => undefined, has: () => false, delete: () => undefined }),
}));
vi.mock('@/lib/server/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/rate-limit')>()),
  limitAttempts: async (checks: AttemptCheck[]) => { attempts.push(...checks); },
  recordAttempts: async (checks: AttemptCheck[]) => { recorded.push(...checks); },
}));
vi.mock('@/lib/server/supabase', () => ({
  supabaseServer: async () => ({
    auth: { signInWithPassword: async () => { signIns += 1; return signIn; } },
    rpc: async (name: string) => { calls.push(name); return { data: null, error: refusal }; },
  }),
}));
vi.mock('@/lib/server/error-log', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/error-log')>()),
  reportError: (error: { message: string }, context: { route: string }) => { reported.push(`${context.route}: ${error.message}`); },
}));
vi.mock('@/lib/server/demo-db', () => ({ createDemoScenario: async () => 'scenario', demoScenarioExists: async () => false }));
vi.mock('@/lib/server/demo-session', () => ({
  DEMO_COOKIE: 'sp_demo', signDemoSession: async () => 'signed', verifyDemoSession: async () => null,
  isUuid: () => false,
}));

const env = { ...process.env };
beforeEach(() => {
  attempts = []; recorded = []; signIn = { error: null }; signIns = 0; calls = []; refusal = missing; reported = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  vi.resetModules();
});
afterEach(() => { process.env = { ...env }; });

const form = (values: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(values)) fd.set(k, v); return fd; };
const busy = { status: 429, code: 'over_request_rate_limit', message: 'Request rate limit reached' };

describe('demo entry', () => {
  const enter = async () => (await import('@/actions/demo')).enterDemo({ ok: false }, form({ persona: 'student' }));

  it('lets a whole class into the public demo from one campus address', async () => {
    Object.assign(process.env, { NEXUS_DEMO_MODE: 'supabase', NEXUS_DEMO_PASSWORD: 'demo-password' });
    const { LIMITS } = await import('@/lib/server/rate-limit');
    await expect(enter()).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(attempts).toEqual([{ rule: LIMITS.demo, id: '198.51.100.7' }]);
    expect(LIMITS.demo).toMatchObject({ limit: 120, windowSeconds: 60 });
  });

  it('keeps the local DEMO, which creates a database per visitor, at 30 a minute', async () => {
    process.env.NEXUS_DEMO_MODE = 'local';
    const { LIMITS } = await import('@/lib/server/rate-limit');
    await expect(enter()).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(attempts).toEqual([{ rule: LIMITS.demoLocal, id: '198.51.100.7' }]);
    expect(LIMITS.demoLocal).toMatchObject({ limit: 30, windowSeconds: 60 });
    expect(LIMITS.demoLocal.name).not.toBe(LIMITS.demo.name);
  });

  it('says "too many attempts" when Supabase is busy, and "not available" for anything else', async () => {
    Object.assign(process.env, { NEXUS_DEMO_MODE: 'supabase', NEXUS_DEMO_PASSWORD: 'demo-password' });
    signIn = { error: busy };
    expect(await enter()).toMatchObject({ ok: false, error: 'rate_limited' });
    signIn = { error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
    expect(await enter()).toMatchObject({ ok: false, error: 'demo_disabled' });
    expect(signIns).toBe(2);
    expect(calls).toEqual([]);
  });

  it('has the shared demo restart when somebody arrives, not when they change persona, and works where it cannot', async () => {
    Object.assign(process.env, { NEXUS_DEMO_MODE: 'supabase', NEXUS_DEMO_PASSWORD: 'demo-password' });
    await expect(enter()).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(calls).toEqual(['sp_demo_restart']);
    const { switchPersona } = await import('@/actions/demo');
    await expect(switchPersona({ ok: false }, form({ persona: 'company' }))).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(calls).toHaveLength(1);
    expect(reported).toEqual([]);
    // If it has the function and it fails, people still get in, and AINDEV finds out in «Errores».
    refusal = { code: '21000', message: 'DELETE requires a WHERE clause' };
    await expect(enter()).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(reported).toEqual(['sp_demo_restart: DELETE requires a WHERE clause']);
  });
});

describe('account sign-in', () => {
  const login = async () => (await import('@/actions/auth')).login({ ok: false }, form({ email: 'Ana@Example.com', password: 'una-contraseña-larga' }));

  it('counts a wrong password against the account', async () => {
    signIn = { error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
    expect(await login()).toMatchObject({ ok: false, error: 'invalid_credentials' });
    expect(recorded.map((check) => check.rule.name)).toEqual(['login-fail']);
  });

  it('does not call a busy Supabase a wrong password, nor count it against the account', async () => {
    signIn = { error: busy };
    expect(await login()).toMatchObject({ ok: false, error: 'rate_limited' });
    signIn = { error: { status: 429, message: 'Too many requests' } };
    expect(await login()).toMatchObject({ ok: false, error: 'rate_limited' });
    expect(recorded).toEqual([]);
    expect(signIns).toBe(2);
  });
});
