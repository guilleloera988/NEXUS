import { expect, test, type Page } from '@playwright/test';
import { enterDemo, switchTo, watchConsole, type Persona } from './helpers';

/*
 * «Quiero entrevistar a …»: what each one finds behind the button of a credential, and what happens when the answer is no.
 * The way of a company that signs up from there, up to the job, is in first-days.spec.ts.
 */
const CODE = 'SKP-2026-4A7C-91D2';
const VALERIA = '10000000-0000-4000-8000-000000000014';
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

async function ask(page: Page, position: string) {
  await page.getByText('Prácticas', { exact: true }).click();
  await page.getByLabel('¿Para qué puesto o proyecto?').fill(position);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
}

test('the button says to each one what they can do with it', async ({ page, browser, baseURL }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass');
  const shared = (await page.getByRole('link', { name: 'Ver en línea' }).first().getAttribute('href'))!;
  const { pathname, search } = new URL(shared);

  // Without an account: in the demo there is no company to register, so it offers to enter as one.
  const visitor = await browser.newPage({ baseURL, locale: 'es-MX' });
  await visitor.goto(pathname + search);
  await visitor.getByRole('link', { name: 'Quiero entrevistar a María' }).click();
  await title(visitor, 'Pídele una entrevista a María');
  await expect(visitor.getByRole('button', { name: 'Probarlo como empresa' })).toBeVisible();
  await visitor.goto(`/skillpass/maria-torres-demo${search}`);
  await expect(visitor.getByRole('link', { name: 'Quiero entrevistar a María' })).toHaveAttribute('href', `/entrevista/${CODE}${search}`);
  await visitor.goto('/entrevista/SKP-2026-0000-0000');
  await title(visitor, 'Esta credencial no está disponible');
  await visitor.close();

  await page.goto(`/entrevista/${CODE}`);
  await title(page, 'Así te encuentra una empresa');
  await fromPublic(page, 'supervisor');
  await page.goto(`/entrevista/${CODE}`);
  await title(page, 'La pide quien administra la cuenta');
  await fromPublic(page, 'university');
  await page.goto(`/entrevista/${CODE}`);
  await title(page, 'Esto es para empresas');
  // Their own interviews are for students and companies.
  await page.goto('/interviews');
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(errors).toEqual([]);
});

test('a company asks from a profile, takes it back, asks again and gets a no', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  // Valeria already joined after an interview: her profile offers another one.
  await page.goto(`/talent/${VALERIA}`);
  await expect(page.getByRole('button', { name: 'Quiero entrevistar a Valeria' })).toBeVisible();
  await page.goto(`/entrevista/${CODE}`);
  await page.getByLabel('¿Para qué puesto o proyecto?').fill('Analista de datos');
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByText('Completa «¿Qué le ofreces?».')).toBeVisible(); // nobody is told «job» by default
  await ask(page, 'Analista de datos');
  await expect(page.getByText('Tu solicitud ya le llegó a María.')).toBeVisible();
  const request = page.getByRole('article').filter({ hasText: 'María Torres' });
  await expect(request).toContainText('Prácticas: Analista de datos');
  await expect(request.getByText('Sin respuesta')).toBeVisible();
  await expect(page.getByText('maria.torres@')).toHaveCount(0);
  await page.goto(`/entrevista/${CODE}`);
  await expect(page.getByText('Ya le pediste una entrevista.')).toBeVisible();
  await page.getByRole('link', { name: 'Ver mis entrevistas' }).click();
  await request.getByRole('button', { name: 'Retirar solicitud' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Retirar solicitud' }).click();
  await expect(request.getByText('Retirada', { exact: true })).toBeVisible();

  await page.goto(`/entrevista/${CODE}`);
  await ask(page, 'Analista de compras');
  await switchTo(page, 'student');
  await page.goto('/interviews');
  const received = page.getByRole('article').filter({ hasText: 'Analista de compras' });
  await expect(received.getByText('Empresa verificada por AINDEV')).toBeVisible();
  // Something looks wrong: AINDEV gets the report with the company it is about.
  await received.getByRole('button', { name: 'Reportar un problema' }).click();
  await page.getByRole('dialog').getByLabel('Descripción').fill('Me pidieron un depósito para la entrevista.');
  await page.getByRole('dialog').getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toBeVisible();
  await page.keyboard.press('Escape');
  await received.getByRole('button', { name: 'No, gracias' }).click();
  await expect(page.getByText('Le avisamos que ahora no puedes.')).toBeVisible();

  await switchTo(page, 'company');
  await page.goto('/notifications');
  await page.getByText('María Torres no puede por ahora con la entrevista para «Analista de compras».').click();
  await page.waitForURL('**/interviews');
  await expect(page.getByText('María no puede por ahora. Podrás volver a pedirla 90 días después.')).toBeVisible();
  await page.goto(`/entrevista/${CODE}`);
  await expect(page.getByRole('button', { name: 'Enviar solicitud' })).toHaveCount(0);
  await expect(page.getByText('Respondió que por ahora no puede.')).toBeVisible();

  // AINDEV verifies the company that was waiting, and its request reaches María.
  await fromPublic(page, 'admin');
  await page.goto('/notifications');
  await page.getByText('Agroindustrias del Centro (DEMO) quiere entrevistar a María Torres.').click();
  await page.waitForURL(/\/dashboard#/);
  await page.getByRole('button', { name: /^Verificar: Agroindustrias/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Verificar/ }).click();
  await expect(page.getByRole('button', { name: /^Verificar: Agroindustrias/ })).toHaveCount(0);
  await page.goto('/admin/incidents');
  await expect(page.getByRole('listitem').filter({ hasText: 'Me pidieron un depósito' })).toContainText('Nova Manufacturing (DEMO) quiere entrevistar a María Torres');
  await switchTo(page, 'student');
  await expect(page.getByRole('region', { name: 'Tu siguiente paso' })).toContainText('Agroindustrias del Centro (DEMO) quiere entrevistarte');
  await page.goto('/profile/data');
  await expect(page.getByRole('region', { name: 'Entrevistas que te pidieron' })).toContainText('Agroindustrias del Centro (DEMO)');
  expect(errors).toEqual([]);
});

/** The public page has no bar of personas: back to the home first. */
async function fromPublic(page: Page, persona: Persona) {
  await page.goto('/dashboard');
  await switchTo(page, persona);
}
