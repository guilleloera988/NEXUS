import { expect, test } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

/* Improvement B7: the help center, the getting-started card and the ways to reach support. */

test('anyone finds the role guides, the answers and how to write to support', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/help');
  await expect(page.getByRole('heading', { name: 'Ayuda', level: 1 })).toBeVisible();
  for (const role of ['Estudiantes', 'Empresas', 'Supervisores', 'Universidades']) {
    await expect(page.locator('details > summary').filter({ hasText: role }).first()).toBeVisible();
  }
  // Guides start closed for a visitor; opening one shows its steps with their links.
  await expect(page.getByText('Registra tu organización')).toBeHidden();
  await page.locator('details#company > summary').click();
  await expect(page.getByText('Registra tu organización')).toBeVisible();
  await expect(page.locator('details#company').getByRole('link', { name: 'Crear reto' })).toHaveAttribute('href', '/challenges/new');

  await page.getByText('Olvidé mi contraseña').click();
  await expect(page.getByRole('link', { name: 'Recuperar contraseña' })).toHaveAttribute('href', '/forgot-password');

  const write = page.getByRole('link', { name: 'Escribir a soporte' });
  await expect(write).toHaveAttribute('href', 'mailto:soporte@aindev.com.mx?subject=Ayuda%20con%20SkillPass');
  await expect(page.locator('#contact')).toContainText('Nunca te pediremos tu contraseña');
  // The public footer names the mailbox too.
  await expect(page.locator('footer').getByRole('link', { name: 'soporte@aindev.com.mx' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a link to a guide or a question opens it', async ({ page }) => {
  await page.goto('/help#university');
  await expect(page.locator('details#university')).toHaveAttribute('open', '');
  await expect(page.getByText('Vincula a tus estudiantes', { exact: true })).toBeVisible();
  await page.goto('/help#faq-vath');
  await expect(page.getByText('Verified Applied Talent Hours: horas de trabajo aplicado')).toBeVisible();
});

test('sign-in, not-found and error pages point to help and support', async ({ page }) => {
  await page.goto('/login');
  await page.getByText('¿Problemas para entrar?').getByRole('link', { name: 'Ver ayuda' }).click();
  await page.waitForURL('**/help#account');
  await expect(page.getByRole('heading', { name: 'Cuenta y acceso' })).toBeVisible();
  const missing = await page.goto('/no-existe-esta-pagina');
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Ver ayuda' })).toHaveAttribute('href', '/help');
});

test('a company sees its getting-started card until it hides it, and its own guide first', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  const card = page.getByRole('region', { name: 'Primeros pasos como Empresa' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('link')).toHaveCount(4);
  await expect(card.getByRole('link', { name: 'Ver la guía completa' })).toHaveAttribute('href', '/help#company');
  await card.getByRole('button', { name: 'Ocultar' }).click();
  await expect(card).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Nova Manufacturing (DEMO)' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Primeros pasos como Empresa' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Menú de usuario' }).click();
  await page.getByRole('menuitem', { name: 'Ayuda y soporte' }).click();
  await page.waitForURL('**/help');
  const first = page.locator('details').first();
  await expect(first).toHaveAttribute('id', 'company');
  await expect(first).toHaveAttribute('open', '');
  await expect(first).toContainText('Tu cuenta');
  expect(errors).toEqual([]);
});

test('a student reaches the student guide from the dashboard', async ({ page }) => {
  test.setTimeout(240_000);
  await enterDemo(page, 'student');
  // The sidebar has Help too.
  await expect(page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Ayuda', exact: true })).toHaveAttribute('href', '/help');
  await page.getByRole('link', { name: '¿Dudas? Ver la guía para estudiantes' }).click();
  await page.waitForURL('**/help#student');
  await expect(page.locator('details#student')).toHaveAttribute('open', '');
  await expect(page.locator('details#student')).toContainText('Tu cuenta');
});
