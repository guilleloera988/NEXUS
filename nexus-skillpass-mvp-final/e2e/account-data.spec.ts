import { expect, test } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

/* Right of access and of cancellation (C11): "Ver y descargar mis datos" and "Eliminar mi cuenta" on the profile page. */
// Needs migration 20261203000003 in the embedded DEMO.
test.skip(!!process.env.E2E_SUPABASE, 'requires the embedded DEMO with migration 20261203000003');

test('a student reads their data, saves it as a PDF or as JSON; a demo account cannot be deleted', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Tus datos y tu cuenta' })).toBeVisible();

  // Everything in words first (H35 of the general rehearsal), one heading per kind of record.
  await page.getByRole('link', { name: 'Ver y descargar mis datos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tus datos en SkillPass' })).toBeVisible();
  const evidence = page.getByRole('region', { name: 'Evidencias' });
  await expect(evidence).toContainText('Mapa del proceso comercial (as-is)');
  await expect(evidence).toContainText('Estado: Aprobada');
  const opened = await page.request.get((await evidence.getByRole('link', { name: 'Abrir archivo' }).first().getAttribute('href'))!);
  expect(opened.status()).toBe(200);
  await page.getByRole('navigation', { name: 'Contenido' }).getByRole('link', { name: /^Credenciales/ }).click();
  await expect(page.getByRole('heading', { name: 'Credenciales' })).toBeInViewport();
  // The PDF is the browser's own, of the data alone.
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = 'yes'; }; });
  await page.getByRole('button', { name: 'Descargar / imprimir PDF' }).click();
  await expect(page.locator('body[data-printed="yes"]')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('Datos personales de María Torres')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Descargar archivo JSON' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // The same as a file for other systems: the person's own records.
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar archivo JSON' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^skillpass-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8')));
  expect(data).toMatchObject({ format: 'skillpass-personal-data', profile: { full_name: expect.stringContaining('María') } });
  expect(data.credentials.length).toBeGreaterThan(0);

  // Deleting explains what would happen, and the demo account says why it cannot.
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eliminar mi cuenta' });
  await expect(dialog.getByText('Credenciales vigentes que se revocarán', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Las cuentas de la demo no se pueden eliminar.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Eliminar mi cuenta definitivamente' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('anonymous visitors cannot see or download anyone\'s data', async ({ page, request }) => {
  const res = await request.get('/api/me/export');
  expect(res.status()).toBe(401);
  await page.goto('/profile/data');
  await expect(page).toHaveURL(/\/login/);
});
