import { expect, test, type Page } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

/* Improvement B6: the error log (browser → /api/client-errors → database → Talent OS) and the health check. */
// Writes to the error log: the embedded DEMO only, never the shared Supabase demo.
test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');

/** An uncaught error as the browser reports it from one of the app's own bundles. */
async function throwInPage(page: Page, message: string) {
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/client-errors') && r.request().method() === 'POST');
  await page.evaluate((text) => {
    const error = new TypeError(text);
    error.stack = `TypeError: ${text}\n    at render (${location.origin}/_next/static/chunks/app/page-e2e.js:1:42)`;
    window.dispatchEvent(new ErrorEvent('error', { error, message: text, filename: `${location.origin}/_next/static/chunks/app/page-e2e.js` }));
  }, message);
  expect((await sent).status()).toBe(204);
}

test('a browser error reaches Talent OS, notifies the admins and can be resolved', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'admin');
  await throwInPage(page, 'E2E: lista de retos sin datos (correo ana@uni.mx)');

  // The admins hear about it, and the overview says how many are open.
  await page.goto('/notifications');
  await expect(page.getByText('Error en la plataforma: TypeError en /dashboard.')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByText('1 error abierto')).toBeVisible();
  await page.getByRole('link', { name: 'Revisar errores' }).click();
  await page.waitForURL('**/admin/errors');

  const item = page.locator('main li').filter({ hasText: 'E2E: lista de retos sin datos' });
  await expect(item).toBeVisible();
  // Stored without the e-mail address, with where and how often it happened.
  await expect(item).toContainText('E2E: lista de retos sin datos (correo <email>)');
  await expect(item).toContainText('Navegador');
  await expect(item).toContainText('/dashboard');
  await expect(item).toContainText('1 vez ·');
  await item.getByText('Detalles').click();
  await expect(item.locator('pre')).toContainText('/_next/static/chunks/app/page-e2e.js:1:42');

  await item.getByRole('button', { name: 'Marcar como resuelto' }).click();
  await expect(page.getByText('Sin errores abiertos')).toBeVisible();
  await page.getByRole('link', { name: /^Resueltos/ }).click();
  await expect(page.locator('main li').filter({ hasText: 'E2E: lista de retos sin datos' })).toContainText('Resuelto');
  await expect(page.locator('main li').filter({ hasText: 'E2E: lista de retos sin datos' }).getByRole('button', { name: 'Reabrir' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('noise and foreign reports are not stored', async ({ page }) => {
  test.setTimeout(240_000);
  await enterDemo(page, 'admin');
  const post = (data: unknown, headers: Record<string, string> = {}) => page.request.post('/api/client-errors', { data, headers });
  // A browser extension's error, a bad body and a report from another site.
  expect((await post({ kind: 'error', name: 'Error', message: 'boom', stack: 'Error: boom\n    at chrome-extension://abc/content.js:1:1', path: '/dashboard' })).status()).toBe(204);
  expect((await post({ kind: 'nope', message: 'x', path: '/' })).status()).toBe(400);
  expect((await post({ kind: 'error', message: 'x', path: '/' }, { origin: 'https://evil.example' })).status()).toBe(403);
  await page.goto('/admin/errors');
  await expect(page.getByText('Sin errores abiertos')).toBeVisible();
});

test('only AINDEV opens the error log', async ({ page }) => {
  test.setTimeout(240_000);
  await enterDemo(page, 'company');
  await page.goto('/admin/errors');
  await page.waitForURL('**/dashboard');
});

test('the health check says the app is up and how its database is configured', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toBe('no-store');
  expect(await res.json()).toMatchObject({ status: 'ok', database: 'off', demoMode: 'local' });
});
