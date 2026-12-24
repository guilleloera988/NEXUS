import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { expect, test } from '@playwright/test';
import { SAMPLE_PDF, enterDemo, isoDate, logProgress, parseCsv, switchTo, watchConsole } from './helpers';

/*
 * Acceptance test — critical flow (FLOW 01 → FLOW 10), executed through the real UI in one
 * isolated DEMO scenario. Persona switches keep the same database, exactly as an evaluator would.
 */
test('FLOW 01–10 · challenge → progress in one form → validation → SkillPass → public verification → QR → analytics', async ({ page, browser, baseURL }) => {
  test.setTimeout(600_000);
  const errors = watchConsole(page);
  const stamp = Date.now().toString(36).toUpperCase();
  const title = `E2E ${stamp} · Bitácora digital de mantenimiento`;
  const evidenceTitle = `Diagnóstico de mantenimiento ${stamp}`;
  const taskTitle = `Levantar las órdenes de mantenimiento ${stamp}`;
  // Small, spread-out entries keep the test repeatable on shared backends (16 h/day limit per student).
  const hours = 2;
  const activityDay = -(1 + (Date.now() % 6));
  let challengeId = '';
  let code = '';
  let vathBefore = 0;
  let publicLink = '';

  await test.step('baseline · university analytics before the flow', async () => {
    await enterDemo(page, 'university');
    const csv = await page.request.get('/api/university/students.csv');
    expect(csv.status()).toBe(200);
    const maria = parseCsv(await csv.text()).find((r) => r.Estudiante === 'María Torres');
    expect(maria).toBeDefined();
    vathBefore = Number(maria!['Horas verificadas']);
  });

  await test.step('FLOW 01 · company creates and publishes a challenge that persists', async () => {
    await switchTo(page, 'company');
    await page.goto('/challenges/new');
    const publish = page.getByRole('button', { name: 'Publicar', exact: true });
    const next = page.getByRole('button', { name: 'Siguiente' });
    // One of the ready-made examples fills the form; the company changes what it needs.
    await page.getByRole('button', { name: /^Mejorar un proceso/ }).click();
    await page.getByLabel('Nombre del reto').fill(title);
    await page.getByLabel('¿Qué problema quieres resolver?').fill('Las órdenes de mantenimiento se registran en papel y se pierden entre turnos.');
    await page.getByLabel('¿Cómo sabrás que quedó resuelto?').fill('Un prototipo de bitácora digital validado con el equipo de planta.');
    await next.click();
    await expect(page.locator('#del-t-0')).toHaveValue('Mapa del proceso actual');
    await page.locator('#del-t-0').fill('Prototipo de bitácora digital');
    await page.locator('#comp-0').selectOption({ label: 'Automatización de procesos · Técnica' });
    await next.click();
    // The industry, the place and the only supervisor of the team come filled in; without somebody to validate it cannot be published.
    const supervisor = page.getByLabel('Supervisor del reto');
    await expect(supervisor.locator('option:checked')).toHaveText('Carlos Méndez · Supervisor');
    await expect(page.getByLabel('Ubicación')).toHaveValue('Aguascalientes, Ags.');
    await supervisor.selectOption('');
    await expect(publish).toBeDisabled();
    await expect(page.getByText('Para publicarlo falta:')).toBeVisible();
    await supervisor.selectOption({ label: 'Carlos Méndez · Supervisor' });
    // The end follows the start and the length.
    await page.getByLabel('Fecha de inicio').fill(isoDate(-7));
    await page.getByLabel('Duración (semanas)').fill('9');
    await expect(page.getByLabel('Fecha de fin')).toHaveValue(isoDate(-7 + 9 * 7 - 3));
    await expect(page.getByText('Para publicarlo falta:')).toHaveCount(0);
    await expect(publish).toBeEnabled();
    await publish.click();
    await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
    challengeId = page.url().split('/').pop()!;
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText('Convocatoria abierta').first()).toBeVisible();
    await page.goto('/challenges?scope=mine');
    await expect(page.getByText(title)).toBeVisible();
  });

  await test.step('FLOW 02 · student applies, company assigns, student reaches the workspace', async () => {
    await switchTo(page, 'student');
    await page.goto(`/challenges/${challengeId}`);
    await expect(page.getByText('Compatibilidad, de 0 a 100')).toBeVisible();
    await page.getByLabel('¿Por qué quieres participar?').fill('Ya automaticé procesos comerciales en Nova y quiero aplicar lo aprendido en mantenimiento.');
    await page.getByRole('button', { name: 'Enviar postulación' }).click();
    await expect(page.getByText('Tu postulación')).toBeVisible();

    await switchTo(page, 'company');
    await page.goto(`/challenges/${challengeId}?tab=candidates`);
    await expect(page.getByText('María Torres').first()).toBeVisible();
    await page.getByRole('button', { name: 'Aceptar y asignar' }).click();
    await expect(page.getByText('Aceptada').first()).toBeVisible();

    await switchTo(page, 'student');
    const res = await page.goto(`/workspace/${challengeId}`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });

  await test.step('FLOW 03 · 04 · student logs progress in one form (task, evidence and hours) and sends it; the hours stay pending', async () => {
    await page.goto(`/workspace/${challengeId}?tab=progress`);
    const dialog = await logProgress(page, {
      newTask: taskTitle, what: `${evidenceTitle}. Entrevistas con técnicos y revisión de las órdenes del último trimestre.`, hours, date: isoDate(activityDay),
      file: { name: 'diagnóstico mantenimiento.pdf', mimeType: 'application/pdf', buffer: SAMPLE_PDF },
    });
    await expect(dialog).toBeHidden();
    // The first sentence names the entry and its evidence.
    await expect(page.getByText(evidenceTitle, { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Borrador').first()).toBeVisible();
    await page.goto(`/workspace/${challengeId}?tab=tasks`);
    await expect(page.getByText(taskTitle)).toBeVisible();

    // The overview says what is still to be sent, and sends it.
    await page.goto(`/workspace/${challengeId}`);
    await expect(page.getByRole('heading', { name: 'Tienes avances sin enviar' })).toBeVisible();
    await page.getByRole('button', { name: 'Enviar a validación' }).click();
    const send = page.getByRole('dialog', { name: 'Enviar a validación' });
    await expect(send.getByText('Carlos Méndez recibirá 1 registro de horas (2 h) y 1 evidencia.', { exact: false })).toBeVisible();
    await send.getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.waitForURL(/submitted=1/);
    await expect(page.getByText('Enviado a validación.', { exact: false })).toBeVisible();
    await page.goto(`/workspace/${challengeId}?tab=progress`);
    await expect(page.getByText('En validación').first()).toBeVisible();
  });

  let evidenceHref = '';
  await test.step('FLOW 05 · supervisor reviews hours and evidence', async () => {
    await switchTo(page, 'supervisor');
    await page.goto('/validations');
    const row = page.getByRole('listitem').filter({ hasText: title }).filter({ hasText: 'María Torres' });
    await row.getByRole('link', { name: /^Revisar/ }).click();
    await page.waitForURL(/\/validations\/[0-9a-f-]{36}/);
    await expect(page.getByText(evidenceTitle).first()).toBeVisible();
    evidenceHref = (await page.locator('a[href^="/api/evidence/"]').first().getAttribute('href')) ?? '';
    expect(evidenceHref).toMatch(/^\/api\/evidence\/[0-9a-f-]{36}\/file$/);
    const file = await page.request.get(evidenceHref);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toContain('application/pdf');
    expect((await file.body()).subarray(0, 4).toString()).toBe('%PDF');
  });

  await test.step('FLOW 06 · supervisor validates hours, evidence and competencies; credential issued', async () => {
    await page.getByRole('radiogroup', { name: 'Automatización de procesos' }).getByRole('radio', { name: /^4/ }).click();
    await page.getByLabel('Un comentario para el estudiante').fill('Buen levantamiento y documentación clara.');
    await page.getByRole('radio', { name: /^Sí: terminar y emitir su credencial/ }).check();
    await page.getByRole('button', { name: 'Confirmar y emitir' }).click();
    await page.waitForURL(/done=1/);
    const alert = page.getByText(/SKP-\d{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/).first();
    await expect(alert).toBeVisible();
    code = /SKP-\d{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/.exec((await alert.textContent()) ?? '')![0];
  });

  await test.step('FLOW 07 · SkillPass shows the project, verified VATH and competencies', async () => {
    await switchTo(page, 'student');
    await page.goto('/my-skillpass');
    const card = page.getByRole('article').filter({ hasText: code });
    await expect(card).toBeVisible();
    await expect(card.getByText(title)).toBeVisible();
    await expect(card.getByRole('listitem').filter({ hasText: 'Automatización de procesos · Avanzado' })).toBeVisible();
    // Public link as the student shares it. In the local DEMO it carries the scenario id (?demo=…).
    publicLink = (await card.getByRole('link', { name: 'Ver en línea' }).getAttribute('href')) ?? '';
    expect(publicLink.startsWith(`${baseURL}/verify/${code}`)).toBe(true);
    await page.goto(`/workspace/${challengeId}?tab=progress`);
    await expect(page.getByText('Verificada').first()).toBeVisible();
  });

  await test.step('FLOW 08 · the public URL verifies the credential without signing in', async () => {
    const anon = await browser.newContext({ locale: 'es-MX' });
    const pub = await anon.newPage();
    const pubErrors = watchConsole(pub);
    const res = await pub.goto(publicLink);
    expect(res?.status()).toBe(200);
    await expect(pub.getByText('Credencial válida').first()).toBeVisible();
    await expect(pub.getByText('María Torres').first()).toBeVisible();
    await expect(pub.getByText(title).first()).toBeVisible();
    await expect(pub.getByText(evidenceTitle)).toHaveCount(0);
    await pub.goto('/verify/SKP-2026-0000-0000');
    await expect(pub.getByText('Credencial no encontrada')).toBeVisible();
    const privateFile = await pub.request.get(evidenceHref);
    expect([401, 403, 404]).toContain(privateFile.status());
    expect(pubErrors).toEqual([]);
    await anon.close();
  });

  await test.step('FLOW 09 · the QR encodes and opens the verification URL', async () => {
    const anon = await browser.newContext({ locale: 'es-MX' });
    const pub = await anon.newPage();
    await pub.goto(publicLink);
    const qr = pub.locator('[data-qr-value]').first();
    await expect(qr).toHaveAttribute('data-qr-value', publicLink);
    const png = PNG.sync.read(await qr.screenshot({ scale: 'device' }));
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(decoded?.data).toBe(publicLink);
    await pub.goto(decoded!.data);
    await expect(pub.getByText('Credencial válida').first()).toBeVisible();
    await anon.close();
  });

  await test.step('FLOW 10 · university analytics reflect the newly verified hours', async () => {
    await switchTo(page, 'university');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const csv = await page.request.get('/api/university/students.csv');
    const maria = parseCsv(await csv.text()).find((r) => r.Estudiante === 'María Torres');
    expect(Number(maria!['Horas verificadas'])).toBeCloseTo(vathBefore + hours, 2);
  });

  expect(errors).toEqual([]);
});
