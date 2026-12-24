import { expect, test } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

/* Residual risks of the security review (docs/SECURITY.md §6): R-3 frozen competencies, R-1 leaving an organization,
   R-2 role changes by owners and managers, and R-4 teammates' work shown without its review. */
// Needs migrations 20261203000002 and 20261212000001 and writes data: never run it against the shared Supabase demo.
test.skip(!!process.env.E2E_SUPABASE, 'requires the embedded DEMO with migrations 20261203000002 and 20261212000001');

const SEEDED_CHALLENGE = '40000000-0000-4000-8000-000000000001'; // Automatización del proceso comercial: it has applications

test('the competencies of a challenge with applications are shown but cannot change', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await page.goto(`/challenges/${SEEDED_CHALLENGE}/edit`);
  await page.getByRole('button', { name: 'El trabajo' }).click();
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
  await expect(page.getByRole('button', { name: 'Salir del equipo' })).toHaveCount(0);

  await switchTo(page, 'supervisor');
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Salir del equipo' }).click();
  const dialog = page.getByRole('dialog', { name: /Salir de/ });
  await dialog.getByRole('button', { name: 'Salir de la organización' }).click();
  await expect(dialog.getByText('Supervisas retos que no han terminado', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('an owner changes a member’s role, and is never offered their own (R-2)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await page.goto('/organization');
  await expect(page.getByRole('heading', { name: 'Equipo' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cambiar el rol de Laura/ })).toHaveCount(0);

  await page.getByRole('button', { name: /^Cambiar el rol de Carlos/ }).click();
  const dialog = page.getByRole('dialog', { name: /^Rol de Carlos/ });
  await expect(dialog.getByText('Rol actual: Supervisor.')).toBeVisible();
  // Laura is an owner: she may name another owner. The current role is not offered again.
  await expect(dialog.getByRole('radio')).toHaveCount(2);
  await expect(dialog.getByRole('radio', { name: /^Responsable/ })).toBeVisible();
  await dialog.getByRole('radio', { name: /^Gestor/ }).check();
  await dialog.getByRole('button', { name: 'Guardar rol' }).click();
  await expect(dialog.getByText('Rol actualizado. La persona recibió un aviso.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();

  const carlos = page.getByRole('listitem').filter({ hasText: 'Carlos Méndez' });
  await expect(carlos.getByText(/^Gestor/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('teammates’ evidence shows as submitted, without the reviewer’s comment (R-4)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto(`/workspace/${SEEDED_CHALLENGE}?tab=progress`);
  await expect(page.getByText('El resultado de cada una solo lo ven su autor y quienes revisan.', { exact: false })).toBeVisible();
  // María's own approved work keeps its status and comment.
  const mine = page.getByRole('listitem').filter({ hasText: 'Mapa del proceso comercial' });
  await expect(mine.getByText('Aprobada', { exact: true })).toBeVisible();
  await expect(mine.getByText('Comentario del revisor', { exact: false })).toBeVisible();
  // Diego's work: shared with the team, its review is not.
  const diego = page.getByRole('listitem').filter({ hasText: 'por Diego Ramírez' });
  await expect(diego.first()).toBeVisible();
  for (const card of await diego.all()) {
    await expect(card.getByText('Enviada', { exact: true })).toBeVisible();
    await expect(card.getByText('Comentario del revisor', { exact: false })).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
