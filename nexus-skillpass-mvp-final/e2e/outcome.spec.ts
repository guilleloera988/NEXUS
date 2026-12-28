import { expect, test } from '@playwright/test';
import { enterDemo, switchTo, watchConsole } from './helpers';

/*
 * How a challenge ends: the company learns who would be left without a credential before it cannot be undone, says in
 * three taps how it went, and each one hears what is for them: AINDEV everything, who took part only the good news.
 */
const CHALLENGE = '40000000-0000-4000-8000-000000000001';

test('finishing a challenge warns who has no credential, asks how it went and tells each one their part', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'company');
  await page.goto(`/challenges/${CHALLENGE}`);
  const dialog = page.getByRole('dialog', { name: 'Terminar el reto' });

  // Somebody waits for a review: that goes first, and there is nothing to press by mistake.
  await page.getByRole('button', { name: 'Terminar el reto' }).click();
  await expect(dialog.getByText('Falta revisar 1 avance')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Terminar/ })).toHaveCount(0);
  await dialog.getByRole('link', { name: 'Ir a revisar' }).click();
  await page.getByRole('link', { name: /Revisar/ }).first().click();
  await page.getByRole('button', { name: 'Confirmar avance' }).click();
  await page.waitForURL(/done=1/);

  await page.goto(`/challenges/${CHALLENGE}`);
  await page.getByRole('button', { name: 'Terminar el reto' }).click();
  await expect(dialog.getByText('Diego Ramírez y María Torres aún no tienen su credencial')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Ver el trabajo del equipo' })).toHaveAttribute('href', `/workspace/${CHALLENGE}`);
  await expect(dialog.getByRole('group', { name: '¿Harías otro reto?' })).toHaveCount(0); // one question first

  // With the keyboard: the arrows choose, as in any group of options.
  await dialog.getByRole('radio', { name: 'Sí' }).focus();
  await page.keyboard.press('Space');
  await expect(dialog.getByRole('radio', { name: 'Sí' }).first()).toBeChecked();
  await dialog.getByRole('group', { name: '¿Contratarías a alguien del equipo?' }).getByText('Sí', { exact: true }).click();
  await dialog.getByRole('group', { name: '¿Harías otro reto?' }).getByText('Tal vez', { exact: true }).click();
  await dialog.getByLabel('¿Qué cambió en tu empresa?').fill('Cotizar nos toma un día; antes eran tres.');
  await dialog.getByLabel('AINDEV puede citar esta frase con mi nombre y el de la empresa').check();
  await dialog.getByRole('button', { name: 'Terminar sin emitirla' }).click();
  await expect(page.getByText('Reto terminado. Gracias por contarnos cómo te fue.')).toBeVisible();

  const said = page.locator('#resultado');
  for (const text of ['Te sirvió el resultado', 'Contratarías a alguien del equipo', 'Tal vez harías otro reto', '«Cotizar nos toma un día; antes eran tres.»', 'AINDEV puede citar esta frase.']) await expect(said.getByText(text)).toBeVisible();
  await expect(said.getByRole('link', { name: /María Torres/ })).toHaveAttribute('href', /^\/talent\//);
  await expect(page.getByRole('button', { name: 'Terminar el reto' })).toHaveCount(0);

  // Its supervisor may correct it, but the permission was to quote Laura by name: they are asked for their own.
  await switchTo(page, 'supervisor');
  await page.goto(`/challenges/${CHALLENGE}`);
  await said.getByRole('button', { name: 'Cambiar la respuesta' }).click();
  await expect(said.getByLabel('¿Qué cambió en tu empresa?')).toHaveValue('Cotizar nos toma un día; antes eran tres.');
  await expect(said.getByLabel(/AINDEV puede citar/)).not.toBeChecked();

  // Corrected by Laura: the form keeps what she said, and she takes the permission back.
  await switchTo(page, 'company');
  await page.goto('/profile/data');
  await expect(page.getByRole('region', { name: 'Lo que dijiste de retos terminados' })).toContainText('AINDEV puede citarte: Sí');
  await page.goto(`/challenges/${CHALLENGE}`);
  await said.getByRole('button', { name: 'Cambiar la respuesta' }).click();
  await expect(said.getByLabel(/AINDEV puede citar/)).toBeChecked();
  await expect(said.getByLabel('¿Qué cambió en tu empresa?')).toHaveValue('Cotizar nos toma un día; antes eran tres.');
  await said.getByLabel(/AINDEV puede citar/).uncheck();
  await said.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(said.getByText('AINDEV no citará esta frase.')).toBeVisible();

  // María: the good news, without the sentence that may not be quoted, and nothing about hiring. Her home moves on.
  await switchTo(page, 'student');
  await expect(page.getByRole('region', { name: 'Tu siguiente paso' })).not.toContainText('Envía tus avances');
  await page.goto('/notifications');
  await page.getByText('Nova Manufacturing (DEMO) dice que el resultado de «Automatización del proceso comercial» le sirvió.').click();
  await page.goto(`/workspace/${CHALLENGE}`);
  await expect(page.getByRole('heading', { name: 'Nova Manufacturing (DEMO) dice que el resultado le sirvió' })).toBeVisible();
  await expect(page.getByText('El reto terminó sin que se emitiera tu credencial')).toBeVisible();
  await expect(page.getByText('Cotizar nos toma un día')).toHaveCount(0);
  await expect(page.getByText(/ontratar/)).toHaveCount(0);

  // Her university does not hear that she stopped: the challenge ended.
  await switchTo(page, 'university');
  await page.goto('/pilot');
  await expect(page.getByRole('row', { name: /María Torres/ })).toContainText('Terminó un reto');

  // AINDEV: every case, and which company has not said.
  await switchTo(page, 'admin');
  await page.getByRole('link', { name: 'Resultados' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Resultados' })).toBeVisible();
  await expect(page.getByText('2 de 3')).toBeVisible();
  const cases = page.getByRole('article');
  await expect(cases).toHaveCount(2);
  await expect(cases.first()).toContainText('Solo para AINDEV: pide permiso antes de citarla.');
  await expect(cases.first().getByRole('button', { name: 'Copiar caso' })).toHaveCount(0);
  await expect(cases.last().getByRole('button', { name: 'Copiar caso' })).toBeVisible();
  await expect(page.getByText('Bajío Logistics Hub (DEMO)')).toBeVisible();
  expect(errors).toEqual([]);
});

test('only AINDEV opens the outcomes', async ({ page }) => {
  for (const persona of ['company', 'student', 'university'] as const) {
    await enterDemo(page, persona);
    await page.goto('/admin/outcomes');
    await expect(page).toHaveURL(/\/dashboard$/);
  }
});
