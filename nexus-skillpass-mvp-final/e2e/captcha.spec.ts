import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { watchConsole } from './helpers';
import { CAPTCHA_SERVER, TURNSTILE_TEST_SITE_KEY } from './support/servers';

/*
 * The CAPTCHA (Cloudflare Turnstile) in a real browser.
 *
 * Without TURNSTILE_SITE_KEY (the server every other spec uses) nothing about Turnstile reaches the page. The CAPTCHA
 * server (CI runs; e2e/support/servers.ts) has a site key and points Supabase at e2e/support/fake-supabase-auth.mjs,
 * which records the token each Auth call carries and, like Supabase with CAPTCHA protection on, refuses a missing or
 * spent one. Turnstile itself is a stub served at its real address, so the page's CSP applies to its script and frame.
 */

/** Turnstile's browser API, explicit rendering; `__turnstileStub` lets the test finish or break the check. */
const TURNSTILE_STUB = `(() => {
  const widgets = new Map();
  const run = Math.random().toString(36).slice(2, 10);
  let issued = 0;
  const latest = () => [...widgets.values()].at(-1);
  window.__turnstileStub = {
    renders: [], resets: 0,
    solve() { issued += 1; const token = 'e2e-' + run + '-' + issued; latest().options.callback(token); return token; },
    fail() { latest().options['error-callback'](); },
  };
  window.turnstile = {
    render(container, options) {
      const stub = window.__turnstileStub;
      stub.renders.push({ sitekey: options.sitekey, language: options.language, size: options.size, responseField: options['response-field'] });
      const id = 'widget-' + stub.renders.length;
      const frame = document.createElement('iframe');
      frame.src = 'https://challenges.cloudflare.com/e2e-widget/' + id;
      frame.title = 'Turnstile';
      frame.style.cssText = 'width:100%;height:65px;border:0';
      container.appendChild(frame);
      widgets.set(id, { options, frame });
      return id;
    },
    reset() { window.__turnstileStub.resets += 1; },
    remove(id) { widgets.get(id)?.frame.remove(); widgets.delete(id); },
  };
})();`;

type Stub = {
  renders: { sitekey: string; language: string; size: string; responseField: boolean }[];
  resets: number; solve: () => string; fail: () => void;
};
const turnstile = (page: Page) => ({
  /** Finishes the check once the widget is on the page: it hands the page a new token. */
  solve: async () => {
    await expect(page.locator('iframe[title="Turnstile"]')).toBeVisible();
    return page.evaluate(() => (window as unknown as { __turnstileStub: Stub }).__turnstileStub.solve());
  },
  fail: () => page.evaluate(() => (window as unknown as { __turnstileStub: Stub }).__turnstileStub.fail()),
  state: () => page.evaluate(() => {
    const { renders, resets } = (window as unknown as { __turnstileStub: Stub }).__turnstileStub;
    return { renders, resets };
  }),
});

/** Serves the stub for Turnstile's script and frame; returns what the page asked Cloudflare for. */
async function stubTurnstile(page: Page) {
  const asked: string[] = [];
  await page.route('https://challenges.cloudflare.com/**', (route) => {
    const url = new URL(route.request().url());
    asked.push(url.pathname + url.search);
    return url.pathname === '/turnstile/v0/api.js'
      ? route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB })
      : route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Turnstile</title><p>stub</p>' });
  });
  return asked;
}

type AuthCall = { path: string; grant?: string | null; email?: string | null; token?: string | null; unexpected?: boolean };
async function authCalls(request: APIRequestContext, email?: string): Promise<AuthCall[]> {
  const calls = (await (await request.get(`${CAPTCHA_SERVER?.auth}/__calls`)).json()) as AuthCall[];
  return email ? calls.filter((call) => call.email === email) : calls;
}

const unique = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@example.com`;

/** Types the sign-in fields (React empties the form after each attempt). */
async function fillSignIn(page: Page, email: string) {
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill('una-contraseña-de-prueba');
}

test('without a site key, nothing about Turnstile reaches the page', async ({ page, request }) => {
  const errors = watchConsole(page);
  const cloudflare: string[] = [];
  page.on('request', (req) => { if (req.url().includes('challenges.cloudflare.com')) cloudflare.push(req.url()); });
  const response = await page.goto('/login');
  const csp = response?.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).not.toContain('challenges.cloudflare.com');
  expect(csp).not.toContain('frame-src');
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  await expect(page.getByRole('group', { name: 'Verificación de seguridad' })).toHaveCount(0);
  await expect(page.locator('input[name="captcha_token"]')).toHaveCount(0);
  expect((await (await request.get('/api/health')).json()).captcha).toBe('off');
  expect(cloudflare).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe('with a site key', () => {
  test.skip(!CAPTCHA_SERVER, 'needs the CAPTCHA server, which only CI runs start (e2e/support/servers.ts)');
  const app = CAPTCHA_SERVER?.app ?? '';

  test.afterEach(async ({ request }) => {
    // Nothing reached the stand-in except the calls the forms are meant to make.
    expect((await authCalls(request)).filter((call) => call.unexpected)).toEqual([]);
  });

  test('sign-in waits for the check, sends its token to Supabase Auth and asks for a new one after each attempt', async ({ page, request }) => {
    const errors = watchConsole(page);
    const asked = await stubTurnstile(page);
    const response = await page.goto(`${app}/login`);
    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic' https:\/\/challenges\.cloudflare\.com;/);
    expect(csp).toContain('frame-src https://challenges.cloudflare.com');
    expect((await (await request.get(`${app}/api/health`)).json()).captcha).toBe('on');

    // The widget draws its frame (allowed by frame-src) inside the form.
    await expect(page.getByRole('group', { name: 'Verificación de seguridad' }).locator('iframe')).toBeVisible();
    const widget = turnstile(page);
    expect((await widget.state()).renders).toEqual([{ sitekey: TURNSTILE_TEST_SITE_KEY, language: 'es', size: 'flexible', responseField: false }]);
    expect(asked).toEqual(['/turnstile/v0/api.js?render=explicit', '/e2e-widget/widget-1']);

    const email = unique('captcha.login');
    await fillSignIn(page, email);
    const submit = page.getByRole('button', { name: 'Iniciar sesión' });
    await expect(submit).toBeDisabled();

    const first = await widget.solve();
    await expect(submit).toBeEnabled();
    await expect(page.locator('input[name="captcha_token"]')).toHaveValue(first);
    await submit.click();
    await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    // Supabase spent the token on that attempt: the check starts over and the button waits for it.
    await expect(submit).toBeDisabled();
    await expect(page.locator('input[name="captcha_token"]')).toHaveValue('');
    expect((await widget.state()).resets).toBe(1);

    await fillSignIn(page, email);
    const second = await widget.solve();
    await submit.click();
    await expect.poll(async () => (await authCalls(request, email)).map(({ path, grant, token }) => [path, grant, token])).toEqual([
      ['/auth/v1/token', 'password', first], ['/auth/v1/token', 'password', second],
    ]);
    await expect(submit).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test('the server refuses a missing or spent token and says what to do', async ({ page, request }) => {
    await stubTurnstile(page);
    await page.goto(`${app}/login`);
    const email = unique('captcha.replay');
    await fillSignIn(page, email);
    const form = page.locator('form').filter({ has: page.locator('input[name="captcha_token"]') });
    const field = page.locator('input[name="captcha_token"]');

    // A script that skips the check (the button is disabled, so it submits the form itself): nothing reaches Supabase.
    await form.evaluate((f: HTMLFormElement) => f.requestSubmit());
    await expect(page.getByText('Espera a que termine la verificación de seguridad y vuelve a intentarlo.')).toBeVisible();
    expect(await authCalls(request, email)).toEqual([]);

    // A token Supabase already saw: refused, and the visitor is told to let the check finish again.
    await fillSignIn(page, email);
    const token = await turnstile(page).solve();
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    await fillSignIn(page, email);
    await field.evaluate((input: HTMLInputElement, spent) => { input.value = spent; }, token);
    await form.evaluate((f: HTMLFormElement) => f.requestSubmit());
    await expect(page.getByText('La verificación de seguridad no fue válida o ya venció.', { exact: false })).toBeVisible();
    expect((await authCalls(request, email)).map((call) => call.token)).toEqual([token, token]);
  });

  test('password recovery sends its token', async ({ page, request }) => {
    await stubTurnstile(page);
    await page.goto(`${app}/forgot-password`);
    const email = unique('captcha.recover');
    await page.getByLabel('Correo electrónico').fill(email);
    const submit = page.getByRole('button', { name: 'Enviar enlace' });
    await expect(submit).toBeDisabled();
    const token = await turnstile(page).solve();
    await submit.click();
    await expect(page.getByText('Si hay una cuenta con ese correo, te llegará un enlace en unos minutos.')).toBeVisible();
    expect(await authCalls(request, email)).toEqual([{ path: '/auth/v1/recover', grant: null, email, token }]);
    // Whoever has no account with that address is not left waiting for an e-mail that will never come.
    await expect(page.getByText('¿No te llega? Revisa Spam', { exact: false })).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Crear cuenta' }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test('sign-up sends its token', async ({ page, request }) => {
    await stubTurnstile(page);
    await page.goto(`${app}/signup`);
    const email = unique('captcha.signup');
    await page.locator('label').filter({ hasText: 'Estudiante' }).first().click();
    await page.getByLabel('Nombre completo').fill('Estudiante CAPTCHA');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill('Una-clave-de-prueba-2026');
    const submit = page.getByRole('button', { name: 'Crear cuenta' });
    await expect(submit).toBeDisabled();
    const token = await turnstile(page).solve();
    await submit.click();
    await page.waitForURL(/\/signup\/check-email$/);
    expect(await authCalls(request, email)).toEqual([{ path: '/auth/v1/signup', grant: null, email, token }]);
  });

  test('an account that never confirmed its e-mail asks for it again with a new token', async ({ page, request }) => {
    await stubTurnstile(page);
    await page.goto(`${app}/login`);
    const email = unique('pending.captcha');
    await fillSignIn(page, email);
    const first = await turnstile(page).solve();
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.waitForURL(/\/signup\/check-email\?pending=1$/);

    // A new page, a new widget: the sign-in token is not reused.
    const resend = page.getByRole('button', { name: 'Reenviar el correo de confirmación' });
    await expect(resend).toBeDisabled();
    const second = await turnstile(page).solve();
    await resend.click();
    await expect(page.getByText('Listo: te enviamos un enlace nuevo.', { exact: false })).toBeVisible();
    expect((await authCalls(request, email)).map(({ path, token }) => [path, token])).toEqual([
      ['/auth/v1/token', first], ['/auth/v1/resend', second],
    ]);
  });

  test('when the check cannot load or breaks, the form says so and waits', async ({ page }) => {
    // Blocked (a content blocker, a network that drops Cloudflare): the visitor learns why the button stays off.
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    await page.goto(`${app}/login`);
    await expect(page.getByText('No se pudo cargar la verificación de seguridad de Cloudflare.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled();

    // Loaded but failing: the token is dropped until Turnstile issues a new one.
    await page.unroute('https://challenges.cloudflare.com/**');
    await stubTurnstile(page);
    await page.reload();
    const widget = turnstile(page);
    const submit = page.getByRole('button', { name: 'Iniciar sesión' });
    await widget.solve();
    await expect(submit).toBeEnabled();
    await widget.fail();
    const problem = page.getByText('La verificación de seguridad no pudo completarse.', { exact: false });
    await expect(problem).toBeVisible();
    await expect(submit).toBeDisabled();
    await widget.solve();
    await expect(problem).toHaveCount(0);
    await expect(submit).toBeEnabled();
  });
});
