import { expect, test } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

/* Right of access and of cancellation (C11): "Descargar mis datos" and "Eliminar mi cuenta" on the profile page. */
// Needs migration 20261203000003 in the embedded DEMO.
test.skip(!!process.env.E2E_SUPABASE, 'requires the embedded DEMO with migration 20261203000003');

test('a student downloads their data; a demo account cannot be deleted', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Tus datos y tu cuenta' })).toBeVisible();

  // The download is a JSON file with the person's own records.
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar mis datos' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^skillpass-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8')));
  expect(data).toMatchObject({ format: 'skillpass-personal-data', profile: { full_name: expect.stringContaining('María') } });
  expect(data.credentials.length).toBeGreaterThan(0);

  // Deleting explains what would happen, and the demo account says why it cannot.
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eliminar mi cuenta' });
  await expect(dialog.getByText('Credenciales vigentes que se revocarán', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Las cuentas de la demo no se pueden eliminar.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Eliminar mi cuenta definitivamente' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('anonymous visitors cannot download anyone\'s data', async ({ request }) => {
  const res = await request.get('/api/me/export');
  expect(res.status()).toBe(401);
});
