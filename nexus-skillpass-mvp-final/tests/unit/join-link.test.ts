import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { dictionaries } from '@/lib/i18n';
import { SIGNUP_EMAIL_COOKIE } from '@/lib/server/auth-cookies';
import type { Lookups, Me, MyUniversity, Profile, PublicJoinLink } from '@/lib/types';

/*
 * University sign-up link (migration 20261203000001): the actions and the sign-up wiring. The Supabase client and
 * the RPC layer are fakes; the database rules are covered in database.test.ts.
 */
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const signUps: { email: string; options: { data: Record<string, unknown>; emailRedirectTo: string } }[] = [];
const resends: { options: { emailRedirectTo: string } }[] = [];
const writes: { fn: string; payload: Record<string, unknown> }[] = [];
const jar = new Map<string, { value: string; options?: Record<string, unknown> }>();
const UNIVERSITY = { id: '20000000-0000-4000-8000-000000000002', name: 'Demo University', campus: 'Centro', is_demo: false };
const NOBODY: MyUniversity = { university: null, request: null };
let joinAnswer: Record<string, unknown> = { status: 'linked', university: 'Demo University' };
let joinError: Error | null = null;
let me: Me;
let session: { mode: 'supabase'; userId: string; email: string; joinToken: string | null } | null = null;
let publicLink: PublicJoinLink | null = null;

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
  write: async (fn: string, payload: Record<string, unknown>) => {
    writes.push({ fn, payload });
    if (fn === 'sp_join_university' && joinError) throw joinError;
    return fn === 'sp_join_university' ? joinAnswer : {};
  },
  getMe: async () => me,
  getSession: async () => session,
  publicRead: async (fn: string, payload: { token: string }) => {
    if (fn !== 'sp_public_join_link') throw new Error(`unexpected ${fn}`);
    return payload.token === TOKEN ? publicLink : null;
  },
}));

const env = { ...process.env };
beforeEach(() => {
  signUps.length = 0; resends.length = 0; writes.length = 0; jar.clear();
  joinAnswer = { status: 'linked', university: 'Demo University' };
  joinError = null;
  me = { mode: 'supabase', profile: { id: 'u1', role: 'student', full_name: 'Ana Pruebas', interests: [], university_id: null }, memberships: [] } as unknown as Me;
  session = { mode: 'supabase', userId: 'u1', email: account.email, joinToken: TOKEN };
  publicLink = { university: UNIVERSITY, domains: [], auto_approve: false, expires_at: '2099-01-01T00:00:00Z' };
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
    // The account itself keeps the link: the confirmation e-mail leads to the profile, often on another device.
    expect(signUps[0].options.data).toMatchObject({ account_type: 'student', join_token: TOKEN });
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
      expect(signUps[0].options.data, join).not.toHaveProperty('join_token');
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

/* Rehearsal finding H4: the link was forgotten after the confirmation e-mail, and nobody noticed. */
describe('the last step of the sign-up remembers the university link', () => {
  const profile = { full_name: 'Ana Pruebas', career: 'Ingeniería Industrial', semester: '5', availability: '' };
  const finish = async (values: Record<string, string>) => {
    const { completeOnboarding } = await import('@/actions/profile');
    return completeOnboarding({ ok: false }, form({ ...profile, ...values }));
  };
  const link = async (membership: MyUniversity | null = NOBODY) => (await import('@/lib/server/signup-link')).signupLink(me, membership);
  const used = () => writes.map((w) => w.fn);

  it('finds it in the account, on any device, or in the cookie of an older sign-up', async () => {
    expect(await link()).toEqual({ token: TOKEN, university: UNIVERSITY, autoApprove: false });
    session = { ...session!, joinToken: null };
    expect(await link()).toBeNull();
    jar.set('sp_join', { value: TOKEN });
    expect(await link()).toMatchObject({ token: TOKEN });
  });

  it('offers it only to a student without a university, while the link works', async () => {
    expect(await link(null)).toBeNull();
    expect(await link({ ...NOBODY, university: { id: UNIVERSITY.id, name: UNIVERSITY.name, verified_via: 'university' } })).toBeNull();
    expect(await link({ ...NOBODY, request: { university_id: UNIVERSITY.id, name: UNIVERSITY.name, status: 'pending', requested_at: '2026-12-22T00:00:00Z' } })).toBeNull();
    publicLink = null; // replaced, turned off or expired since
    expect(await link()).toBeNull();
    publicLink = { university: UNIVERSITY, domains: [], auto_approve: true, expires_at: '2099-01-01T00:00:00Z' };
    expect(await link()).toMatchObject({ autoApprove: true });
    me = { ...me, profile: { ...me.profile, role: 'company' } };
    expect(await link()).toBeNull();
  });

  it('shows whose link it is, with that university already chosen', async () => {
    const { OnboardingForm } = await import('@/app/onboarding/onboarding-form');
    const { I18nProvider } = await import('@/lib/i18n/client');
    const lookups = { universities: [{ id: 'other', name: 'Otra Universidad', campus: null }, UNIVERSITY], competencies: [] } as unknown as Lookups;
    const html = async () => {
      const student = { ...me.profile, headline: '', bio: '', location: '', career: '', semester: null, availability: '', hours_per_week: null, open_to_opportunities: false } as Profile;
      const formElement = createElement(OnboardingForm, { profile: student, lookups, declared: [], needsOrganization: false, membership: NOBODY, join: await link() });
      return renderToStaticMarkup(createElement(I18nProvider, { locale: 'es', messages: dictionaries.es } as ComponentProps<typeof I18nProvider>, formElement));
    };
    const withLink = await html();
    expect(withLink).toContain(`<input type="hidden" name="join" value="${TOKEN}"/>`);
    expect(withLink).toContain(`<option value="${UNIVERSITY.id}" selected="">Demo University\u00a0· Centro</option>`);
    expect(withLink).toContain(dictionaries.es.joinLink.onboardingManual.replace('{university}', 'Demo University'));
    publicLink = null;
    const without = await html();
    expect(without).not.toContain('name="join"');
    expect(without).not.toMatch(/<option value="[^"]+" selected=""/);
  });

  it('then says where the request stands, until the university answers', async () => {
    const { UniversityRequestStatus } = await import('@/components/university-status');
    const show = (membership: MyUniversity | null) => renderToStaticMarkup(createElement(UniversityRequestStatus, { membership, t: dictionaries.es }));
    const request = (status: 'pending' | 'rejected' | 'removed') => show({ university: null, request: { university_id: UNIVERSITY.id, name: UNIVERSITY.name, status, requested_at: '2026-12-22T00:00:00Z' } });
    expect(request('pending')).toContain('Solicitud enviada a Demo University. Mientras la revisa');
    expect(request('pending')).not.toContain('href');
    expect(request('rejected')).toMatch(/Demo University no aprobó tu vinculación\..*href="\/profile\?edit=1"/);
    expect(request('removed')).toContain('Demo University retiró tu vinculación.');
    expect([show(null), show(NOBODY), show({ ...NOBODY, university: { id: UNIVERSITY.id, name: UNIVERSITY.name, verified_via: 'join_link' } })]).toEqual(['', '', '']);
  });

  it('joins through it when the profile is saved, before anything else', async () => {
    jar.set('sp_join', { value: TOKEN });
    await expect(finish({ university_id: UNIVERSITY.id, join: TOKEN })).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(writes[0]).toEqual({ fn: 'sp_join_university', payload: { token: TOKEN } });
    expect(used()).toEqual(['sp_join_university', 'sp_complete_onboarding']);
    expect(jar.has('sp_join')).toBe(false);
  });

  it('leaves the usual request when the student chose otherwise or the link no longer works', async () => {
    const { AppError } = await import('@/lib/server/errors');
    for (const [university_id, join] of [['30000000-0000-4000-8000-000000000009', TOKEN], ['', TOKEN], [UNIVERSITY.id, ''], [UNIVERSITY.id, 'nope']]) {
      writes.length = 0;
      await expect(finish({ university_id, join })).rejects.toThrow('NEXT_REDIRECT:/dashboard');
      expect(used(), `${university_id}/${join}`).toEqual(['sp_complete_onboarding']);
    }
    writes.length = 0;
    joinError = new AppError('join_link_invalid', 400); // replaced between opening the page and saving it
    await expect(finish({ university_id: UNIVERSITY.id, join: TOKEN })).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(used()).toEqual(['sp_join_university', 'sp_complete_onboarding']);
    writes.length = 0;
    joinError = new AppError('rate_limited', 429); // anything else is said, and nothing is saved by halves
    expect(await finish({ university_id: UNIVERSITY.id, join: TOKEN })).toMatchObject({ ok: false, error: 'rate_limited' });
    expect(used()).toEqual(['sp_join_university']);
  });
});
