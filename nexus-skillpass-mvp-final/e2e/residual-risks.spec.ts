import { expect, test } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

/* Residual risks of the security review (docs/SECURITY.md §6): R-3 frozen competencies and R-1 leaving an organization. */
// Needs migration 20261203000002 and writes data: never run it against the shared Supabase demo.
test.skip(!!process.env.E2E_SUPABASE, 'requires the embedded DEMO with migration 20261203000002');

const SEEDED_CHALLENGE = '40000000-0000-4000-8000-000000000001'; // Commercial Process Automation: it has applications

test('the competencies of a challenge with applications are shown but cannot change', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await page.goto(`/challenges/${SEEDED_CHALLENGE}/edit`);
  await expect(page.getByText('El reto ya tiene postulaciones', { exact: false })).toBeVisible();
  await expect(page.locator('#comp-0')).toBeDisabled();
  await expect(page.locator('#lvl-0')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Agregar competencia' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('members leave on their own, but not as the only owner or while supervising an open challenge', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await page.goto('/organization');
  await expect(page.getByRole('heading', { name: 'Equipo' })).toBeVisible();
  // Laura is the only owner of Nova: she is not offered to leave.
  await expect(page.getByRole('button', { name: 'Salir', exact: true })).toHaveCount(0);

  await switchTo(page, 'supervisor');
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Salir de/ });
  await dialog.getByRole('button', { name: 'Salir de la organización' }).click();
  await expect(dialog.getByText('Supervisas retos que no han terminado', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});
