import { afterEach, describe, expect, it } from 'vitest';
import { browserOf, isBrowserNoise, LIMITS, nextRoute, normalizeMessage, routePattern, safePath, scrubStack, scrubText } from '@/lib/error-scrub';
import { errorEntry, isExpectedError, recordError } from '@/lib/server/error-log';
import { AppError } from '@/lib/server/errors';

const ID_A = '3f2a1c9e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const ID_B = '00000000-0000-4000-8000-000000000001';

describe('scrubText: what the error log may keep', () => {
  it('removes e-mail addresses, tokens and credentials in headers', () => {
    expect(scrubText('No account for maria.torres+test@Uni.edu.mx (retry)', 600)).toBe('No account for <email> (retry)');
    expect(scrubText('jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl expired', 600)).toBe('jwt <token> expired');
    expect(scrubText('Authorization: Bearer sk_live_abcdefghijklmnop', 600)).toBe('Authorization: Bearer <token>');
  });

  it('drops query strings and secret parameters, keeping the path', () => {
    expect(scrubText('GET https://skillpass.aindev.com.mx/auth/callback?token_hash=abc123&type=recovery failed', 600))
      .toBe('GET https://skillpass.aindev.com.mx/auth/callback?<query> failed');
    expect(scrubText('fetch /api/me/export?email=a@b.co 500', 600)).toBe('fetch /api/me/export?<query> 500');
    expect(scrubText('bad request: code=4F7A-99 and password=hunter2', 600)).toBe('bad request: code=<redacted> and password=<redacted>');
  });

  it('removes row values from database messages', () => {
    expect(scrubText('new row violates check constraint "x". Failing row contains (1, María Torres, maria@x.mx)', 600))
      .toBe('new row violates check constraint "x". Failing row contains (<row>)');
    expect(scrubText('duplicate key value violates unique constraint "profiles_email_key" Key (email)=(ana@uni.mx) already exists', 600))
      .toBe('duplicate key value violates unique constraint "profiles_email_key" Key (email)=(<value>) already exists');
  });

  it('replaces long opaque strings, keeps readable names and file paths, and cuts to the limit', () => {
    expect(scrubText(`key ${'A1b2'.repeat(12)} rejected`, 600)).toBe('key <token> rejected');
    expect(scrubText('gate sb_secret_Q7x2Lm9Pz4Rt8Vw1Ky6Nb3Hc0', 600)).toBe('gate <token>');
    expect(scrubText(`secret ${'0f'.repeat(32)}`, 600)).toBe('secret <hex>');
    expect(scrubText('violates foreign key constraint "university_join_links_organization_id_fkey"', 600))
      .toBe('violates foreign key constraint "university_join_links_organization_id_fkey"');
    expect(scrubText('at node_modules/next/dist/server/app-render/app-render.js:12:5', 600)).toContain('node_modules/next/dist/server');
    const cut = scrubText('word '.repeat(20), 10);
    expect(cut).toHaveLength(10);
    expect(cut.endsWith('…')).toBe(true);
    expect(scrubText(null, 10)).toBe('');
  });
});

describe('paths and routes', () => {
  it('keeps a path without its query, people’s slugs or sign-up codes', () => {
    expect(safePath('/verify/SKP-2026-AAAA-BBBB?demo=1#top')).toBe('/verify/SKP-2026-AAAA-BBBB');
    expect(safePath('/skillpass/maria-torres')).toBe('/skillpass/[slug]');
    expect(safePath('/join/k3J9xQ2mP0aZ7bC1dE4fG5')).toBe('/join/[code]');
    expect(safePath('/talent/maria%40uni.mx')).toBe('/talent/[email]');
    expect(safePath(`/workspace/${ID_A}`)).toBe(`/workspace/${ID_A}`);
    expect(safePath('/reset/AbCdEfGhIjKlMnOpQrStUvWx')).toBe('/reset/[token]');
    expect(safePath('https://skillpass.aindev.com.mx/pilot?x=1')).toBe('/pilot');
    expect(safePath(undefined)).toBe('/');
  });

  it('groups pages by pattern', () => {
    expect(routePattern(`/workspace/${ID_A}`)).toBe('/workspace/[id]');
    expect(routePattern('/verify/CST-2026-AB12-CD34')).toBe('/verify/[code]');
    expect(routePattern('/admin/users?page=2')).toBe('/admin/users');
    expect(routePattern('/challenges/42')).toBe('/challenges/[n]');
  });

  it('turns Next.js route files into the URL they serve', () => {
    expect(nextRoute('/app/(app)/verify/[code]/page')).toBe('/verify/[code]');
    expect(nextRoute('/app/api/university/pilot.csv/route')).toBe('/api/university/pilot.csv');
    expect(nextRoute('/app/page')).toBe('/');
    expect(nextRoute('/app/(app)/admin/[section]')).toBe('/admin/[section]');
    expect(nextRoute(undefined)).toBe('');
  });
});

describe('grouping and stacks', () => {
  it('normalizes ids, codes, numbers and quoted values', () => {
    const a = normalizeMessage(`Challenge ${ID_A} has 3 open tasks for "María" (SKP-2026-AAAA-BBBB)`);
    const b = normalizeMessage(`Challenge ${ID_B} has 12 open tasks for "Jorge" (SKP-2026-CCCC-DDDD)`);
    expect(a).toBe(b);
    expect(a).toBe('Challenge <id> has <n> open tasks for <str> (<code>)');
  });

  it('keeps the first frames of a stack without origins, absolute paths or queries', () => {
    const stack = [
      'TypeError: x is undefined',
      '    at render (https://skillpass.aindev.com.mx/_next/static/chunks/app/page-1a2b.js?v=3:1:200)',
      '    at /var/task/.next/server/app/(app)/pilot/page.js:4:10',
      ...Array.from({ length: 30 }, (_, i) => `    at frame${i} (/var/task/node_modules/react/index.js:${i}:1)`),
    ].join('\n');
    const out = scrubStack(stack);
    expect(out).not.toContain('skillpass.aindev.com.mx');
    expect(out).not.toContain('/var/task');
    expect(out).not.toContain('v=3');
    expect(out).toContain('/_next/static/chunks/app/page-1a2b.js');
    expect(out).toContain('.next/server/app/(app)/pilot/page.js:4:10');
    expect(out.split('\n')).toHaveLength(13);
    expect(scrubStack(undefined)).toBe('');
  });

  it('describes the browser coarsely', () => {
    expect(browserOf('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36'))
      .toBe('Chrome 131 · Android');
    expect(browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'))
      .toBe('Safari 17 · iOS');
    expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox 133 · Windows');
    expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86'))
      .toBe('Edge 131 · Windows');
    expect(browserOf('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'))
      .toBe('Samsung Internet 26 · Android');
    expect(browserOf('')).toBe('');
  });

  it('ignores browser noise that is not SkillPass', () => {
    const origin = 'https://skillpass.aindev.com.mx';
    expect(isBrowserNoise('ResizeObserver loop completed with undelivered notifications.', '', origin)).toBe(true);
    expect(isBrowserNoise('Failed to fetch', 'TypeError: Failed to fetch\n at x (/_next/static/chunks/a.js:1:1)', origin)).toBe(true);
    expect(isBrowserNoise('Loading chunk 123 failed.', '', origin)).toBe(true);
    expect(isBrowserNoise('boom', 'Error: boom\n    at chrome-extension://abc/content.js:1:1', origin)).toBe(true);
    expect(isBrowserNoise('boom', 'Error: boom\n    at https://other.example/widget.js:1:1', origin)).toBe(true);
    expect(isBrowserNoise('x is undefined', `TypeError: x is undefined\n    at ${origin}/_next/static/chunks/app/page.js:1:1`, origin)).toBe(false);
    expect(isBrowserNoise('Minified React error #418', '', origin)).toBe(false);
  });
});

describe('errorEntry and what counts as a failure', () => {
  const env = process.env.VERCEL_GIT_COMMIT_SHA;
  afterEach(() => {
    if (env === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = env;
  });

  it('builds a scrubbed entry with a stable fingerprint', () => {
    process.env.VERCEL_GIT_COMMIT_SHA = '0123456789abcdef0123';
    const a = errorEntry(new TypeError(`No profile for ana@uni.mx (${ID_A})`), { source: 'render', route: '/pilot', path: '/pilot?x=1', userAgent: 'Firefox/133.0 (Windows NT 10.0)' });
    const b = errorEntry(new TypeError(`No profile for luis@uni.mx (${ID_B})`), { source: 'render', route: '/pilot', path: '/pilot' });
    expect(a).toMatchObject({ source: 'render', route: '/pilot', name: 'TypeError', path: '/pilot', release: '0123456789ab', browser: 'Firefox 133 · Windows' });
    expect(a.message).toBe(`No profile for <email> (${ID_A})`);
    expect(a.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(errorEntry(new TypeError('No profile'), { source: 'render', route: '/dashboard' }).fingerprint).not.toBe(a.fingerprint);
    expect(errorEntry(new TypeError('No profile'), { source: 'client', route: '/pilot' }).fingerprint)
      .not.toBe(errorEntry(new TypeError('No profile'), { source: 'render', route: '/pilot' }).fingerprint);
  });

  it('keeps database error codes and handles values that are not errors', () => {
    expect(errorEntry({ code: 'PGRST202', message: 'Could not find the function public.sp_x(p) in the schema cache' }, { source: 'rpc', route: 'sp_x' }))
      .toMatchObject({ name: 'Error', message: '[PGRST202] Could not find the function public.sp_x(p) in the schema cache', route: 'sp_x' });
    expect(errorEntry('plain text failure', { source: 'client' }).message).toBe('plain text failure');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(errorEntry(circular, { source: 'client' }).message).toBe('[object Object]');
    expect(errorEntry(new Error('x'), { source: 'render', digest: 'abc' }).digest).toBe('abc');
    expect(errorEntry(Object.assign(new Error('y'), { digest: '12345' }), { source: 'render' }).digest).toBe('12345');
    expect(errorEntry(new Error('much text '.repeat(500)), { source: 'render' }).message.length).toBe(LIMITS.message);
    // The type is an identifier or nothing: it reaches the admins' notices and e-mails.
    expect(errorEntry({ name: 'Visita https://phish.example ya', message: 'x' }, { source: 'client' }).name).toBe('Error');
    expect(errorEntry({ name: 'PostgrestError', message: 'x' }, { source: 'rpc' }).name).toBe('PostgrestError');
  });

  it('skips domain answers and Next.js control flow', () => {
    expect(isExpectedError(new AppError('forbidden', 403))).toBe(true);
    expect(isExpectedError(new AppError('unexpected', 500))).toBe(true);
    expect(isExpectedError(new AppError('storage_failed', 500))).toBe(false);
    expect(isExpectedError(new Error('demo_expired'))).toBe(true);
    expect(isExpectedError(Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/login;307;' }))).toBe(true);
    expect(isExpectedError(Object.assign(new Error('Dynamic server usage'), { digest: 'DYNAMIC_SERVER_USAGE' }))).toBe(true);
    expect(isExpectedError(new TypeError('x is undefined'))).toBe(false);
    expect(isExpectedError(undefined)).toBe(false);
  });

  it('never throws, whatever it is given, even without a database', async () => {
    for (const value of [undefined, null, 42, 'x', {}, new Error('boom')]) {
      await expect(recordError(value, { source: 'render', route: '/x' })).resolves.toBeUndefined();
    }
  });
});
