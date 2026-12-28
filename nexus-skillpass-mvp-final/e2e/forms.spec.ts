import { randomFillSync } from 'node:crypto';
import { PNG } from 'pngjs';
import { expect, test, type Page } from '@playwright/test';
import { SAMPLE_PDF, enterDemo, logProgress, switchTo, watchConsole } from './helpers';

/*
 * General rehearsal in production (December 2026, docs/ENSAYO-GENERAL.md): what a person writes stays when something
 * goes wrong, every form says how it went, and the credential prints on one sheet.
 */
// Writes data: never run it against the shared Supabase demo.
test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');

const WORKSPACE = '/workspace/40000000-0000-4000-8000-000000000001'; // Automatización del proceso comercial: María is assigned
const OPEN_CHALLENGE = '/challenges/40000000-0000-4000-8000-000000000003'; // Prototipo para medir el consumo de energía: open, and she has not applied
const notice = (page: Page) => page.getByTestId('notice').getByRole('paragraph');
/** Sheets of the PDF the browser would save. */
async function sheets(page: Page) {
  const pdf = await page.pdf({ format: 'Letter' });
  return (pdf.toString('latin1').match(/\/Type \/Page\n/g) ?? []).length;
}

test('a refused form keeps what was written, and a saved list keeps the new option', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/login');
  await page.getByLabel(/Correo/).fill('ana@example.com');
  await page.getByLabel(/Contraseña/).fill('equivocada-123');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(page.getByLabel(/Correo/)).toHaveValue('ana@example.com');

  await enterDemo(page, 'company');
  await page.goto('/organization');
  const size = page.getByLabel('Tamaño');
  const before = await size.inputValue();
  expect(before).not.toBe('1000+');
  await size.selectOption('1000+');
  await page.getByRole('button', { name: 'Guardar', exact: true }).first().click();
  await expect(page.getByText('Cambios guardados.').first()).toBeVisible();
  await expect(size).toHaveValue('1000+');
  await page.reload();
  await expect(size).toHaveValue('1000+');
  expect(errors).toEqual([]);
});

test('a photo over the limit is made lighter on the phone and uploads', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto(`${WORKSPACE}?tab=progress`);
  await page.getByRole('button', { name: 'Agregar evidencia' }).click();
  const dialog = page.getByRole('dialog', { name: 'Agregar evidencia' });
  const file = dialog.locator('input[type="file"]');
  await dialog.getByLabel('Título').fill('Foto de la línea de producción');
  // Noise barely compresses: 1700 × 1300 points weigh more than 6 MB.
  const photo = new PNG({ width: 1700, height: 1300 });
  randomFillSync(photo.data);
  for (let i = 3; i < photo.data.length; i += 4) photo.data[i] = 255;
  const png = PNG.sync.write(photo, { colorType: 2 });
  expect(png.length).toBeGreaterThan(6 * 1024 * 1024);
  await file.setInputFiles({ name: 'linea 3.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.getByText(/^Redujimos la foto de 6\.\d MB a [\d.]+ MB para poder subirla\./)).toBeVisible();
  expect(await file.evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toBe('linea 3.jpg');
  await dialog.getByLabel('Tarea relacionada').selectOption({ label: 'Construir el prototipo del cotizador' });
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
  const item = page.getByRole('listitem').filter({ hasText: 'Foto de la línea de producción' });
  const saved = await page.request.get((await item.getByRole('link', { name: 'Abrir archivo' }).getAttribute('href'))!);
  expect(saved.status()).toBe(200);
  expect(saved.headers()['content-type']).toContain('image/jpeg');
  expect((await saved.body()).length).toBeLessThan(4 * 1024 * 1024);
  expect(errors).toEqual([]);
});

test('evidence: a file over the limit is explained, a lost connection loses nothing, and saving is confirmed', async ({ page }) => {
  const errors = watchConsole(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await enterDemo(page, 'student');
  await page.goto(`${WORKSPACE}?tab=progress`);
  await page.getByRole('button', { name: 'Agregar evidencia' }).click();
  const dialog = page.getByRole('dialog', { name: 'Agregar evidencia' });
  const title = dialog.getByLabel('Título');
  const file = dialog.locator('input[type="file"]');
  const save = dialog.getByRole('button', { name: 'Guardar' });
  await title.fill('Foto del área de trabajo');
  await dialog.getByLabel('Tarea relacionada').selectOption({ label: 'Construir el prototipo del cotizador' });

  // More than the 4 MB a request can carry, and not a photo that can be made lighter: said here, not by an error page.
  await file.setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(6 * 1024 * 1024)]) });
  const tooLarge = dialog.getByRole('alert').filter({ hasText: 'Ese archivo pesa 6.0 MB y el máximo es 4 MB.' });
  await expect(tooLarge).toBeVisible();
  await save.click();
  await expect(dialog).toBeVisible();
  await expect(title).toHaveValue('Foto del área de trabajo');

  await file.setInputFiles({ name: 'avance.pdf', mimeType: 'application/pdf', buffer: SAMPLE_PDF });
  await expect(tooLarge).toHaveCount(0);
  await page.context().setOffline(true);
  await save.click();
  // Under a long form, the message is brought into sight.
  await expect(dialog.getByText('No pudimos conectar con SkillPass.')).toBeInViewport({ ratio: 1 });
  await expect(title).toHaveValue('Foto del área de trabajo');
  await page.context().setOffline(false);
  await save.click();
  // The dialog is gone, so the confirmation shows above the page until it is closed.
  await expect(dialog).toBeHidden();
  await expect(notice(page)).toHaveText(/evidencia/i);
  await page.getByTestId('notice').getByRole('button', { name: 'Cerrar' }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByText('Foto del área de trabajo').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a refused field says what it needs, under it and by its name on screen, until it is corrected', async ({ page }) => {
  const errors = watchConsole(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await enterDemo(page, 'student');
  await page.goto(OPEN_CHALLENGE);
  const why = page.getByLabel('¿Por qué quieres participar?');
  const send = page.getByRole('button', { name: 'Enviar postulación' });
  // Too short: the browser itself stops it at the field.
  await why.pressSequentially('Porque soy el mejor');
  await send.click();
  await expect(why).toBeFocused();
  expect(await why.evaluate((el: HTMLTextAreaElement) => el.validity.tooShort)).toBe(true);
  // What only the server sees: twenty characters, almost all of them spaces.
  await why.fill('');
  await why.pressSequentially(`Porque sí${' '.repeat(15)}`);
  await send.click();
  const reason = page.getByRole('alert').filter({ hasText: 'Escribe al menos 20 caracteres en «¿Por qué quieres participar?».' });
  await expect(reason).toHaveCount(1);
  await expect(reason).toBeInViewport({ ratio: 1 });
  await expect(why).toBeFocused();
  await expect(why).toHaveAttribute('aria-invalid', 'true');
  await expect(why).toHaveAccessibleDescription(/^Escribe al menos 20 caracteres/);
  await why.pressSequentially(' y quiero aprender con ustedes');
  await expect(reason).toHaveCount(0);
  await expect(why).not.toHaveAttribute('aria-invalid', 'true');

  // The challenge editor posts one JSON value, and still points at the control.
  await enterDemo(page, 'company');
  await page.goto('/challenges/new');
  const problem = page.getByLabel('¿Qué problema quieres resolver?');
  await page.getByLabel('Nombre del reto').fill('Reto de prueba');
  await problem.fill('Corto     '); // ten characters for the browser, five for the server
  await page.getByLabel('¿Cómo sabrás que quedó resuelto?').fill('Un objetivo que se puede verificar.');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Escribe al menos 10 caracteres en «¿Qué problema quieres resolver?».' })).toBeInViewport({ ratio: 1 });
  await expect(problem).toBeFocused();
  await expect(page).toHaveURL(/\/challenges\/new/);
  expect(errors).toEqual([]);
});

test('logging progress: in the evening the date is still today, and what is refused is neither lost nor half saved', async ({ page }) => {
  const errors = watchConsole(page);
  // 19:07 in central Mexico, when it is already tomorrow in UTC.
  const utcDay = new Date().toISOString().slice(0, 10);
  const mexicoDay = new Date(Date.parse(utcDay) - 86_400_000).toISOString().slice(0, 10);
  await page.clock.setFixedTime(new Date(`${utcDay}T01:07:00Z`));
  await enterDemo(page, 'student');
  await page.goto(`${WORKSPACE}?tab=progress`);
  await page.getByRole('button', { name: 'Registrar avance' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Registrar avance' });
  const date = dialog.getByLabel('Fecha');
  const what = dialog.getByLabel('¿Qué hiciste?');
  const send = dialog.getByRole('button', { name: 'Guardar borrador' });
  await expect(date).toHaveValue(mexicoDay);
  await expect(date).toHaveAttribute('max', mexicoDay);

  await dialog.getByLabel('¿En qué trabajaste?').selectOption({ label: 'Otra tarea…' });
  await dialog.getByLabel('Nombre de la tarea').fill('Analizar los paros');
  await what.fill('Revisé los registros de paros de la línea. Los agrupé por causa.');
  await dialog.getByLabel('Horas').fill('1.5');
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'paros.pdf', mimeType: 'application/pdf', buffer: SAMPLE_PDF });
  await date.evaluate((el) => el.removeAttribute('max')); // a crafted request: the database refuses it as well
  await date.fill('2099-01-01');
  await send.click();
  await expect(dialog.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  await expect(what).toHaveValue(/^Revisé los registros/);
  await expect(dialog.getByLabel('Horas')).toHaveValue('1.5');
  await expect(date).toHaveValue('2099-01-01');
  // The task and the evidence it had already created are taken back: another look finds nothing.
  const other = await page.context().newPage();
  await other.goto(`${WORKSPACE}?tab=progress`);
  await expect(other.getByText('Revisé los registros de paros', { exact: false })).toHaveCount(0);
  await other.goto(`${WORKSPACE}?tab=tasks`);
  await expect(other.getByRole('button', { name: 'Nueva tarea' })).toBeVisible();
  await expect(other.getByText('Analizar los paros')).toHaveCount(0);
  await other.close();

  await date.fill(mexicoDay);
  await send.click();
  await expect(dialog).toBeHidden();
  await expect(notice(page)).toHaveText('Avance guardado. Envíalo a validación cuando quieras.');
  await expect(page.getByText('Revisé los registros de paros de la línea', { exact: true }).first()).toBeVisible();
  await page.goto(`${WORKSPACE}?tab=tasks`);
  await expect(page.getByText('Analizar los paros')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('buttons that act at once say how it went, and ask before deleting', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto(`${WORKSPACE}?tab=tasks`);
  // Without a connection the page stays, says so, and the button works again afterwards.
  const task = page.getByRole('listitem').filter({ hasText: 'Probar el prototipo con tres vendedores' });
  await page.context().setOffline(true);
  await task.getByRole('button', { name: 'Empezar' }).click();
  await expect(notice(page)).toHaveText(/^No pudimos conectar con SkillPass\./);
  await page.context().setOffline(false);
  await task.getByRole('button', { name: 'Terminar' }).click();
  await expect(notice(page)).toHaveText('Tarea guardada.');
  await expect(task.getByRole('button', { name: 'Reabrir' })).toBeVisible();

  // An hours draft: deleting it asks first.
  await page.goto(`${WORKSPACE}?tab=progress`);
  let dialog = await logProgress(page, { what: 'Registro de más. Se creó por error y se borra.', hours: 0.5, url: 'https://example.com/error' });
  await expect(dialog).toBeHidden();
  const entry = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Eliminar: Registro de más' }) });
  await expect(entry).toBeVisible();
  await entry.getByRole('button', { name: 'Eliminar: Registro de más' }).click();
  dialog = page.getByRole('dialog', { name: 'Eliminar registro' });
  await expect(dialog.getByText('¿Eliminar el registro «Registro de más» (0.5 h)?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(entry).toBeVisible();
  await entry.getByRole('button', { name: 'Eliminar: Registro de más' }).click();
  await dialog.getByRole('button', { name: 'Eliminar' }).click();
  await expect(notice(page)).toHaveText('Registro eliminado.');
  await expect(entry).toHaveCount(0);

  // A refusal is explained where it was asked: the supervisor of an open challenge cannot be removed.
  await switchTo(page, 'company');
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Quitar a Carlos Méndez' }).click();
  dialog = page.getByRole('dialog', { name: 'Quitar a Carlos Méndez' });
  await dialog.getByRole('button', { name: 'Quitar' }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'asígnales otro supervisor' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Quitar a Carlos Méndez' })).toBeVisible();

  // AINDEV changes a role: the list keeps the new one.
  await switchTo(page, 'admin');
  await page.goto('/admin/users?q=Diego');
  const row = page.getByRole('row').filter({ hasText: 'Diego Ramírez' });
  await row.getByRole('combobox').selectOption('company');
  await row.getByRole('button', { name: 'Guardar' }).click();
  await expect(notice(page)).toHaveText('Cambios guardados.');
  await expect(row.getByRole('combobox')).toHaveValue('company');
  await expect(row.getByRole('cell').nth(1)).toHaveText('Empresa');
  expect(errors).toEqual([]);
});

test('a credential, the public SkillPass and an hours certificate print on one sheet each', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass');
  await page.evaluate(() => { window.print = () => undefined; }); // the button prepares the page; page.pdf() prints it
  await page.getByRole('button', { name: 'Descargar PDF' }).first().click();
  expect(await sheets(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('heading', { level: 1 })).toBeHidden(); // that credential alone, without the page around it
  await expect(page.getByText(/SKP-\d{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/).filter({ visible: true })).toHaveCount(1);
  await page.emulateMedia({ media: null });

  await page.goto((await page.locator('a[href*="/verify/SKP-"]').filter({ hasText: 'Ver en línea' }).first().getAttribute('href'))!);
  await expect(page.getByText('Credencial válida').first()).toBeVisible();
  expect(await sheets(page)).toBe(1);

  await page.getByRole('link', { name: 'Ver su SkillPass' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'María Torres' })).toBeVisible();
  expect(await sheets(page)).toBe(1);

  await page.goto('/my-skillpass/constancia');
  await page.getByRole('button', { name: 'Emitir constancia' }).click();
  await page.waitForURL(/\/verify\/CST-/);
  await expect(page.getByRole('heading', { name: 'Constancia vigente' })).toBeVisible();
  expect(await sheets(page)).toBe(1);
  expect(errors).toEqual([]);
});
