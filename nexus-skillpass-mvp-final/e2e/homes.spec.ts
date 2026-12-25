import { expect, test } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

/*
 * The redesign of December 2026: the landing page speaks to each kind of visitor, every home starts with one next step,
 * and what cannot be taken back lightly (verifying an organization, publishing one's page) asks first.
 */

test('the landing page tells each visitor their own story, and checks a code', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Demuestra lo que sabes hacer.' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Crear mi cuenta' }).first()).toHaveAttribute('href', '/signup?type=student');
  await expect(page.getByText('¿Me pagan por participar en un reto?')).toBeVisible();

  const visitor = page.getByRole('navigation', { name: 'Soy' });
  await visitor.getByRole('link', { name: 'Empresa' }).click();
  await expect(page).toHaveURL(/\/\?soy=empresa$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Conoce el talento viéndolo trabajar.' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Publicar un reto' }).first()).toHaveAttribute('href', '/signup?type=company');
  await visitor.getByRole('link', { name: 'Universidad' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'La experiencia de tus estudiantes, comprobada.' })).toBeVisible();
  await expect(page.getByText('Un estudiante no aparece en los reportes de mi universidad')).toBeVisible();
  // The figures of the youth employment gap say where they come from.
  await expect(page.getByRole('link', { name: /ManpowerGroup/ })).toHaveAttribute('href', /^https:\/\//);

  await page.getByLabel('¿Te mandaron una credencial? Escribe su código').fill('skp-2026-0000-0000');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await page.waitForURL('**/verify/SKP-2026-0000-0000');
  await expect(page.getByRole('heading', { level: 1, name: 'Credencial no encontrada' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('every home starts with what to do next, and the button leads there', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  const next = (label: string) => page.getByRole('region', { name: label });
  await expect(next('Tu siguiente paso').getByRole('heading', { name: 'Envía tus avances' })).toBeVisible();
  await next('Tu siguiente paso').getByRole('link', { name: 'Registrar avance' }).click();
  // It opens the form at once.
  await expect(page.getByRole('dialog', { name: 'Registrar avance' })).toBeVisible();
  await page.keyboard.press('Escape');

  await switchTo(page, 'company');
  await expect(next('Lo que sigue').getByRole('heading', { name: 'Revisa el avance de Diego Ramírez' })).toBeVisible();
  await next('Lo que sigue').getByRole('link', { name: 'Revisar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Diego Ramírez' })).toBeVisible();

  await page.goto('/dashboard');
  await switchTo(page, 'university');
  await expect(next('Lo que sigue').getByRole('heading', { name: '1 estudiante dejó de registrar horas' })).toBeVisible();
  await next('Lo que sigue').getByRole('link', { name: 'Ver quién' }).click();
  await page.waitForURL('**/pilot#estudiantes');
  await expect(page.getByRole('row', { name: /Diego Ramírez/ }).getByText('Sin horas nuevas en 14 días')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a credential is shared from one place, and one\'s page is published only after saying what will be seen', async ({ page }) => {
  test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass');
  await page.getByRole('article').first().getByRole('button', { name: 'Compartir' }).click();
  const share = page.getByRole('dialog', { name: 'Compartir tu credencial' });
  const whatsapp = new URL((await share.getByRole('link', { name: /^WhatsApp/ }).getAttribute('href'))!);
  expect(whatsapp.origin).toBe('https://wa.me');
  expect(whatsapp.searchParams.get('text')).toMatch(/^Comprueba mi credencial «Tablero de inventario para la línea de producción» en SkillPass:\n.+\/verify\/SKP-2026-4A7C-91D2/);
  await page.keyboard.press('Escape');

  await page.goto('/my-skillpass?tab=privacy');
  await page.getByLabel('Publicar mi página SkillPass').uncheck();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  const mine = page.getByRole('region', { name: 'Mi SkillPass' });
  await expect(mine.getByText('Tu página es privada: solo tú la ves')).toBeVisible();
  await expect(mine.getByRole('link', { name: 'Compartir por WhatsApp' })).toHaveCount(0);
  await mine.getByRole('button', { name: 'Publicar mi página' }).click();
  const ask = page.getByRole('dialog', { name: '¿Publicar tu página?' });
  await expect(ask).toContainText('Cualquiera con el enlace verá tu nombre');
  await ask.getByRole('button', { name: 'Publicar mi página' }).click();
  await expect(mine.getByText('Tu página es pública')).toBeVisible();
  // Publishing changes only that: the rest of the choices stay.
  await page.reload();
  for (const choice of ['Publicar mi página SkillPass', 'Mostrar mi universidad', 'Mostrar mi carrera']) await expect(page.getByLabel(choice)).toBeChecked();
  expect(errors).toEqual([]);
});

test('AINDEV verifies an organization only after confirming it', async ({ page }) => {
  test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');
  const errors = watchConsole(page);
  await enterDemo(page, 'admin');
  await page.goto('/admin/organizations');
  const row = page.getByRole('row').filter({ hasText: 'Agroindustrias del Centro' });
  await row.getByRole('button', { name: /^Verificar/ }).click();
  const ask = page.getByRole('dialog', { name: '¿Verificar a Agroindustrias del Centro (DEMO)?' });
  await expect(ask).toContainText('Podrá publicar retos');
  await ask.getByRole('button', { name: 'Cancelar' }).click();
  await expect(row.getByText('Pendiente de verificación')).toBeVisible();
  await row.getByRole('button', { name: /^Verificar/ }).click();
  await ask.getByRole('button', { name: /^Verificar/ }).click();
  await expect(row.getByText('Verificada', { exact: true })).toBeVisible();
  // The log says it in words, not in codes.
  await page.goto('/admin/audit');
  const entry = page.getByRole('row').filter({ hasText: 'Verificación de una organización cambiada' }).first();
  await expect(entry).toContainText('Pendiente de verificación → Verificada');
  expect(errors).toEqual([]);
});

test('whoever signs in never looks at an empty screen', async ({ page }) => {
  await page.goto('/demo', { waitUntil: 'networkidle' });
  type Watched = typeof window & { emptyFrames?: number };
  await page.evaluate(() => {
    const w = window as Watched;
    w.emptyFrames = 0;
    const look = () => {
      // A page, or its shape while it arrives.
      if (!document.querySelector('main, [aria-busy=true]')) w.emptyFrames!++;
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('button', { name: 'Entrar como María' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hola, María' })).toBeVisible();
  // `undefined` would mean that the browser loaded another document and nobody was watching.
  expect(await page.evaluate(() => (window as Watched).emptyFrames)).toBe(0);
});
