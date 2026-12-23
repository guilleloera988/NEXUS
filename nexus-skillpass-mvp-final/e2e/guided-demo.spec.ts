import { expect, test } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

test('guided demo walks the 9 steps across personas', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchConsole(page);
  await page.goto('/demo');
  await page.getByRole('button', { name: /demo guiada/i }).first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 120_000 });
  const guide = page.getByRole('region', { name: 'Demo guiada' });
  await expect(guide).toBeVisible();
  const expected = [
    /\/dashboard/, /\/challenges\//, /\/workspace\/[^?]+$/, /tab=evidence/, /tab=validation/, /\/validations/, /\/my-skillpass/, /\/verify\/SKP-/, /\/dashboard/,
  ];
  for (let step = 1; step <= 9; step += 1) {
    await expect(guide.getByText(`Paso ${step} de 9`)).toBeVisible();
    await expect(page).toHaveURL(expected[step - 1]);
    if (step < 9) await guide.getByRole('button', { name: 'Siguiente paso' }).click();
  }
  await guide.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByRole('button', { name: /Mostrar guía/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('without the guide the page still works: losing the connection while it loads does not take the page down', async ({ page }) => {
  // The guide's own piece of code, loaded after the page.
  const piece = page.waitForResponse(async (r) => r.url().includes('/_next/static/chunks/') && (await r.text()).includes('GuidedDemo:'));
  await enterDemo(page, 'student');
  await page.route((await piece).url(), (route) => route.abort('internetdisconnected'));
  const lost = page.waitForEvent('requestfailed');
  await page.goto('/challenges');
  expect((await lost).url()).toBe((await piece).url());
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar retos' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Mostrar guía/ })).toHaveCount(0);
  await expect(page.getByText('Algo salió mal')).toHaveCount(0);
});
