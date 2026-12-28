import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionState } from '@/lib/action-state';
import { dictionaries } from '@/lib/i18n';

/*
 * What a form shows when its request gets no proper answer (rehearsal finding H1/H27). Before this, a lost connection,
 * a new version or a file over the limit replaced the page by an error screen and took what the person had written.
 */
const reports: { url: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  reports.length = 0;
  vi.resetModules();
  vi.stubGlobal('window', { location: { origin: 'https://skillpass.test', pathname: '/workspace/1' } });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: string }) => {
    reports.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
    return new Response(null, { status: 204 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const run = async (call: () => Promise<ActionState>) => (await import('@/components/ui/form')).runFromBrowser(call);
const fails = (error: unknown) => run(async () => { throw error; });

describe('a Server Action called from the browser', () => {
  it('returns the answer of the server as it is', async () => {
    expect(await run(async () => ({ ok: true, at: 1, message: 'pending' }))).toEqual({ ok: true, at: 1, message: 'pending' });
    expect(await run(async () => ({ ok: false, at: 2, error: 'invalid_field', field: 'title' }))).toEqual({ ok: false, at: 2, error: 'invalid_field', field: 'title' });
  });

  it('leaves redirects to Next', async () => {
    const { redirect } = await import('next/navigation');
    await expect(run(async () => redirect('/dashboard'))).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;.*\/dashboard/) });
    expect(reports).toEqual([]);
  });

  it('says there is no connection when no answer arrives, and does not log it', async () => {
    expect(await fails(new TypeError('Failed to fetch'))).toMatchObject({ ok: false, error: 'no_connection', at: expect.any(Number) });
    vi.stubGlobal('navigator', { onLine: false });
    expect(await fails(new Error('aborted'))).toMatchObject({ ok: false, error: 'no_connection' });
    expect(reports).toEqual([]);
  });

  it('asks to reload when a newer version no longer knows this form', async () => {
    const { UnrecognizedActionError } = await import('next/dist/client/components/unrecognized-action-error');
    expect(await fails(new UnrecognizedActionError('Server Action "x" was not found on the server.'))).toMatchObject({ ok: false, error: 'new_version' });
    expect(reports).toEqual([]);
  });

  it('explains a body over the limit', async () => {
    expect(await fails(new Error('Request Entity Too Large'))).toMatchObject({ ok: false, error: 'file_too_large' });
    expect(await fails(new Error('Body exceeded 5mb limit.'))).toMatchObject({ ok: false, error: 'file_too_large' });
    expect(reports).toEqual([]);
  });

  it('logs anything else, with the page it happened on', async () => {
    const error = new Error('An unexpected response was received from the server.');
    error.stack = `Error: ${error.message}\n    at fetchServerAction (https://skillpass.test/_next/static/chunks/main-app.js:1:2345)`;
    expect(await fails(error)).toMatchObject({ ok: false, error: 'unexpected' });
    expect(reports).toEqual([{ url: '/api/client-errors', body: expect.objectContaining({ kind: 'error', path: '/workspace/1', message: 'An unexpected response was received from the server.' }) }]);
  });

  it.each(['es', 'en'] as const)('has the words for each of them in %s', (locale) => {
    const errors = dictionaries[locale].errors as Record<string, string>;
    for (const key of ['no_connection', 'new_version', 'file_too_large', 'unexpected']) expect(errors[key], key).toMatch(/^[A-ZÁÉÍÓÚ].{20,}\.$/);
  });
});

describe('every form goes through the shared pieces', () => {
  const src = join(import.meta.dirname, '../../src');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));

  // A bare <form action={serverAction}> is wiped after each answer, hides refusals and, without a connection, takes the page down.
  it('no form is bound to a Server Action directly (use ActionForm, QuickForm, ConfirmForm or useFormAction)', () => {
    expect(files.length).toBeGreaterThan(60);
    const offenders = files.filter((f) => /<form\b[^>]*\saction=\{/.test(readFileSync(join(src, f), 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '')));
    expect(offenders).toEqual([]);
    const direct = files.filter((f) => f !== 'components/ui/form.tsx' && readFileSync(join(src, f), 'utf8').includes('useActionState'));
    expect(direct).toEqual([]);
  });
});
