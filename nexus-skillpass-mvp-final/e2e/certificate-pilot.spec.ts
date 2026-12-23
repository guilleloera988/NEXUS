import { expect, test } from '@playwright/test';
import { enterDemo, parseCsv, switchTo, watchConsole } from './helpers';

/* Improvement C10: the student's verifiable hours certificate and the university pilot board. */
// Writes data (certificates, the hours goal): never run it against the shared Supabase demo.
test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');

test('a student issues an hours certificate that anyone can verify by code and QR', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass');
  await page.getByRole('link', { name: 'Constancia de horas' }).click();
  await expect(page.getByRole('heading', { name: 'Lo que dirá tu constancia' })).toBeVisible();
  await page.getByRole('button', { name: 'Emitir constancia' }).click();
  await page.waitForURL(/\/verify\/CST-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}\?demo=/);
  await expect(page.getByRole('heading', { name: 'Constancia vigente' })).toBeVisible();
  await expect(page.getByText('SkillPass hace constar que')).toBeVisible();
  await expect(page.getByText('María', { exact: false }).first()).toBeVisible();
  const url = page.url();
  // The QR encodes this very page.
  await expect(page.locator('[data-qr-value]')).toHaveAttribute('data-qr-value', url);

  // Someone without a session opens the same link.
  const visitor = await (await browser.newContext({ locale: 'es-MX' })).newPage();
  await visitor.goto(url);
  await expect(visitor.getByRole('heading', { name: 'Constancia vigente' })).toBeVisible();
  await visitor.close();

  // The student's page lists it.
  await page.goto('/my-skillpass/constancia');
  await expect(page.getByRole('heading', { name: 'Constancias emitidas' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the university follows its pilot, sets an hours goal and exports the board', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await switchTo(page, 'university');
  await page.getByRole('link', { name: 'Avance del piloto' }).first().click();
  await page.waitForURL('**/pilot');
  await expect(page.getByRole('heading', { name: 'Embudo del piloto' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Requiere atención' })).toBeVisible();
  await expect(page.getByText('Sin meta definida', { exact: false })).toBeVisible();

  await page.getByLabel('Horas por estudiante').fill('40');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Meta guardada.')).toBeVisible();
  await expect(page.getByText('Alcanzaron la meta')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Avance de la meta' })).toBeVisible();

  const csv = await page.request.get('/api/university/pilot.csv');
  expect(csv.status()).toBe(200);
  expect(csv.headers()['content-disposition']).toMatch(/filename="skillpass-piloto-\d{4}-\d{2}-\d{2}\.csv"/);
  // In the reader's language, headers and values.
  const maria = parseCsv(await csv.text()).find((r) => r.Estudiante === 'María Torres');
  expect(maria).toMatchObject({ 'Meta de horas': '40', 'Datos de demostración': 'Sí' });
  expect(Number(maria!['Horas verificadas'])).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('anonymous visitors cannot read the pilot board export', async ({ request }) => {
  expect([401, 403]).toContain((await request.get('/api/university/pilot.csv')).status());
});

test('the verification form also takes certificate codes', async ({ page }) => {
  await page.goto('/verify');
  await expect(page.getByText('También verifica constancias de horas')).toBeVisible();
  await page.getByLabel('Ingresa un ID de credencial').fill('cst-2026-0000-0000');
  await page.getByRole('button', { name: 'Verificar' }).click();
  await page.waitForURL('**/verify/CST-2026-0000-0000');
  await expect(page.getByRole('heading', { name: 'Constancia no encontrada' })).toBeVisible();
});
