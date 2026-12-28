import { expect, test } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

const path = (url: string) => { const u = new URL(url); return `${u.pathname}${u.search}`; };

test('a university shares its sign-up link; visitors see whose it is; changing it voids the old one', async ({ page, browser }) => {
  test.skip(!!process.env.E2E_SUPABASE, 'uses the embedded DEMO personas');
  const errors = watchConsole(page);
  await enterDemo(page, 'university');
  await page.goto('/organization');
  const card = page.locator('#join-link');
  await expect(card.getByRole('heading', { name: 'Invita a tus estudiantes' })).toBeVisible();
  await card.getByRole('button', { name: 'Crear enlace' }).click();
  const url = card.getByTestId('join-link-url');
  await expect(url).toContainText('/join/');
  const link = (await url.textContent())!.trim();
  await expect(card.getByRole('img', { name: 'Código QR del enlace de registro de Demo University' })).toBeVisible();
  await expect(card.getByText('Tú apruebas a quien no use un correo institucional.', { exact: false })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Compartir por WhatsApp' })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/\\?text=.*${encodeURIComponent('/join/')}`));
  await card.getByText('Ajustes del enlace').click();
  await card.getByLabel('Aprobar automáticamente a quien se registre con este enlace').check();
  await card.getByRole('button', { name: 'Guardar' }).click();
  await expect(card.getByText('La vinculación es automática.', { exact: false })).toBeVisible();

  // A visitor without an account sees the university and how joining works.
  const visitor = await browser.newContext({ locale: 'es-MX' });
  const anon = await visitor.newPage();
  await anon.goto(path(link));
  await expect(anon.getByRole('heading', { level: 1, name: 'Únete a Demo University en SkillPass' })).toBeVisible();
  await expect(anon.getByText('Con este enlace, tu vinculación con Demo University queda confirmada al registrarte.')).toBeVisible();
  await expect(anon.getByRole('link', { name: 'Crear mi cuenta de estudiante' })).toHaveAttribute('href', /^\/signup\?type=student&join=[A-Za-z0-9_-]{22}$/);
  await expect(anon.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', /^\/login\?next=%2Fjoin%2F/);
  await visitor.close();

  // The scenario's student already belongs to it.
  await switchTo(page, 'student');
  await page.goto(path(link));
  await expect(page.getByText('Ya perteneces a Demo University.')).toBeVisible();

  // A new link stops the old one at once (the DEMO persona bar lives inside the app, not on public pages).
  await page.goto('/dashboard');
  await switchTo(page, 'university');
  await page.goto('/organization');
  await card.getByText('Ajustes del enlace').click();
  await card.getByRole('button', { name: 'Cambiar enlace' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cambiar enlace' }).click();
  await expect(card.getByTestId('join-link-url')).not.toHaveText(link);
  await page.goto(path(link));
  await expect(page.getByRole('heading', { level: 1, name: 'Este enlace ya no es válido' })).toBeVisible();
  expect(errors).toEqual([]);
});
