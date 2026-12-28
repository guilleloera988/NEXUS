import { expect, test, type Page } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

/*
 * «Hay un reto que va contigo»: a company opens its call, the students it suits hear of it and the company reads how many.
 * With accounts that have just been created, in first-days.spec.ts; who is told and who is not, in database.test.ts.
 */
const SURVEY = '40000000-0000-4000-8000-000000000006';
const NOTICE = 'Hay un reto que va contigo: «Rediseño de la encuesta de satisfacción», de Nova Manufacturing (DEMO).';

async function openCall(page: Page, told: string) {
  await page.goto(`/challenges/${SURVEY}`);
  await expect(page.getByText('Al abrirla avisamos a los estudiantes que van con tu reto.')).toBeVisible();
  await page.getByRole('button', { name: 'Abrir la convocatoria' }).click();
  await expect(page.getByText(told)).toBeVisible();
}

test('a call that opens reaches the students it suits, and the company reads how many', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await openCall(page, 'Avisamos a 3 estudiantes que van con este reto.');
  // How many, never who.
  for (const name of ['María Torres', 'Sofía Herrera', 'Valeria Núñez']) await expect(page.locator('main')).not.toContainText(name);

  await switchTo(page, 'student');
  await page.goto('/notifications');
  await page.getByText(NOTICE).click();
  await page.waitForURL(`**/challenges/${SURVEY}`);
  // The page agrees with the notice.
  await expect(page.getByText('Eres compatible')).toBeVisible();
  await page.getByLabel('¿Por qué quieres participar?').fill('He medido procesos con encuestas y quiero probarlo con clientes reales.');
  await page.getByRole('button', { name: 'Enviar postulación' }).click();
  await expect(page.getByText('Tu postulación')).toBeVisible();

  await switchTo(page, 'company');
  await page.goto(`/challenges/${SURVEY}`);
  await expect(page.getByText('Avisamos a 3 estudiantes que van con este reto. Ya se postuló uno.')).toBeVisible();

  await switchTo(page, 'admin');
  await page.goto('/admin/outcomes');
  await page.getByRole('link', { name: 'Convocatorias' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Rediseño de la encuesta de satisfacción' })).toContainText('3 avisos · 1 postulación');
  expect(errors).toEqual([]);
});

test('a student turns these notices off, and nothing else changes', async ({ page }) => {
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass?tab=privacy');
  await page.getByLabel('Avisarme de los retos que van conmigo').uncheck();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado').first()).toBeVisible();

  await switchTo(page, 'company');
  await openCall(page, 'Avisamos a 2 estudiantes que van con este reto.');

  await switchTo(page, 'student');
  await page.goto('/notifications');
  await expect(page.getByText('Hay un reto que va contigo: «Análisis del alta de proveedores»', { exact: false })).toBeVisible();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await page.goto('/my-skillpass?tab=privacy');
  await expect(page.getByLabel('Avisarme de los retos que van conmigo')).not.toBeChecked();
  for (const other of ['Publicar mi página SkillPass', 'Recibir solicitudes de entrevista']) await expect(page.getByLabel(other)).toBeChecked();
  // She still finds it, with the same compatibility.
  await page.goto('/challenges');
  await expect(page.getByRole('link', { name: 'Rediseño de la encuesta de satisfacción' })).toBeVisible();
});
