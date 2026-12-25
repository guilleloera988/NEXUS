import { expect, test } from '@playwright/test';
import { enterDemo, logProgress, watchConsole } from './helpers';

test('the guided demo walks its 7 steps across personas, and never covers what it asks to press', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchConsole(page);
  await page.goto('/demo');
  await page.getByRole('button', { name: /demo guiada/i }).first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 120_000 });
  const guide = page.getByRole('region', { name: 'Demo guiada' });
  await expect(guide).toBeVisible();
  const next = async (step: number, url: RegExp) => {
    await guide.getByRole('button', { name: 'Siguiente paso' }).click();
    await expect(guide.getByText(`Paso ${step} de 7`)).toBeVisible();
    await expect(page).toHaveURL(url);
  };
  await expect(guide.getByText('Paso 1 de 7')).toBeVisible();
  await next(2, /\/challenges\//);
  await next(3, /\/workspace\/[^?]+\?tab=progress/);
  // It does what the guide says: one form, saved and sent.
  const dialog = await logProgress(page, { what: 'Probé el cotizador con dos casos reales.', hours: 1, url: 'https://example.com/pruebas', send: true });
  await expect(dialog).toBeHidden();
  await next(4, /\/validations/);
  await page.getByRole('link', { name: 'Revisar: María Torres' }).click();
  await page.waitForURL(/\/validations\/[0-9a-f-]{36}/);
  await page.getByRole('radiogroup', { name: 'Análisis de datos' }).getByRole('radio', { name: /^4/ }).click();
  await page.getByRole('radio', { name: /^Sí: terminar y emitir su credencial/ }).check();
  await page.getByRole('button', { name: 'Confirmar y emitir' }).click();
  await page.waitForURL(/done=1/);
  await next(5, /\/my-skillpass/);
  await expect(page.getByRole('article')).toHaveCount(2);
  await next(6, /\/verify\/SKP-/);
  await expect(page.getByRole('heading', { name: 'Credencial válida' })).toBeVisible();
  await next(7, /\/dashboard/);
  await guide.getByRole('button', { name: 'Terminar' }).click();
  await expect(guide).toHaveCount(0);
  // The button that brings it back lives in the demo bar: it takes no room of its own.
  await page.getByRole('region', { name: 'Demo · datos ficticios' }).getByRole('button', { name: /Mostrar guía/ }).click();
  await expect(guide.getByText('Paso 7 de 7')).toBeVisible();
  expect(errors).toEqual([]);
});

test('without the guide the page still works: losing the connection while it loads does not take the page down', async ({ page }) => {
  // The guide's own piece of code, loaded after the page.
  const piece = page.waitForResponse(async (r) => r.url().includes('/_next/static/chunks/') && (await r.text()).includes('GuidedDemo:'));
  await enterDemo(page, 'student');
  await expect(page.getByRole('region', { name: 'Demo · datos ficticios' }).getByRole('button', { name: /Mostrar guía/ })).toBeVisible();
  const url = (await piece).url();
  await page.route(url, (route) => route.abort('internetdisconnected'));
  // Leaving a page also gives up what it was still fetching ahead: only the guide's piece counts.
  const lost = page.waitForEvent('requestfailed', (request) => request.url() === url);
  await page.goto('/challenges');
  await lost;
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar retos' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Mostrar guía/ })).toHaveCount(0);
  await expect(page.getByText('Algo salió mal')).toHaveCount(0);
});
