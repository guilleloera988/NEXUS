import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { SAMPLE_PDF, isoDate, watchConsole } from './helpers';
import { ACCOUNT_SERVER } from './support/servers';

/*
 * The first days of everybody, with real accounts on an empty platform: from the sign-up form to a shared credential.
 * The demo cannot show this (its people are already half way), and this is where somebody new gets lost. It runs against
 * e2e/support/supabase-local.mjs: the real migrations behind the calls the app makes to Supabase.
 */
test.skip(!ACCOUNT_SERVER, 'needs the account server: CI=1 after npm run build');
test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000);

const { app = '', supabase = '' } = ACCOUNT_SERVER ?? {};
const PASSWORD = 'Una-clave-de-prueba-2026';
const EMAIL = { university: 'vinculacion@primeros-dias.example', company: 'direccion@primeros-dias.example', aindev: 'aindev@primeros-dias.example', supervisor: 'supervisor@primeros-dias.example', student: 'ana@primeros-dias.example', recruiter: 'seleccion@primeros-dias.example', waiting: 'espera@primeros-dias.example' };
const NEXT = 'Lo que sigue';
const errors: string[][] = [];
let visitors = 0;

/** Another person, with their own browser and address. */
async function visitor(browser: Browser, phone = false) {
  visitors += 1;
  const context = await browser.newContext({
    ...(phone ? devices['Pixel 7'] : { viewport: { width: 1366, height: 860 } }), baseURL: app, locale: 'es-MX', timezoneId: 'America/Mexico_City',
    reducedMotion: 'reduce', extraHTTPHeaders: { 'x-forwarded-for': `10.7.0.${visitors}` },
  });
  const page = await context.newPage();
  errors.push(watchConsole(page));
  return page;
}
const ask = async (path: string) => (await fetch(supabase + path)).json();
const sql = async (text: string, params: unknown[] = []) => (await fetch(`${supabase}/__sql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: text, params }) })).json();

/** Fills the sign-up form that is on the page and opens the link of the confirmation e-mail. */
async function signUp(page: Page, name: string, email: string) {
  await page.getByLabel('Nombre completo').fill(name);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  const mail = (await ask('/__mail')).filter((m: { to: string }) => m.to === email).at(-1);
  await page.goto(`/auth/callback?token_hash=${mail.token_hash}&type=email&next=/onboarding`);
  await expect(page.getByRole('heading', { name: 'Completa tu perfil' })).toBeVisible();
}
const accountType = (page: Page, type: string) => page.locator('label').filter({ hasText: type }).first().click();
async function secondFactor(page: Page, email: string) {
  await page.waitForURL(/\/mfa/);
  const setUp = page.getByRole('button', { name: 'Configurar' });
  if (await setUp.count()) await setUp.click();
  await page.getByLabel('Código de 6 dígitos').waitFor();
  await page.getByLabel('Código de 6 dígitos').fill((await ask(`/__totp?email=${email}`)).code);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/mfa'));
}
async function signIn(browser: Browser, email: string, { phone = false, factor = false } = {}) {
  const page = await visitor(browser, phone);
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  if (factor) await secondFactor(page, email);
  await page.waitForURL(/\/dashboard/);
  return page;
}
/** The card that says what to do now, on every home. */
const nextStep = (page: Page, label = NEXT) => page.getByRole('region', { name: label });
let challenge = '';

test('a university and a company sign up and know what to do while AINDEV verifies them', async ({ browser }) => {
  const university = await visitor(browser);
  await university.goto('/signup');
  await accountType(university, 'Universidad');
  await signUp(university, 'Coordinación de Vinculación', EMAIL.university);
  await university.getByLabel('Nombre de la institución').fill('Universidad de los Primeros Días');
  await university.getByRole('button', { name: 'Guardar y continuar' }).click();
  await expect(nextStep(university)).toContainText('Estamos verificando tu institución');
  await expect(university.getByRole('link', { name: 'Ver un ejemplo con datos' })).toHaveAttribute('href', '/demo');
  await university.goto('/pilot');
  await expect(university.getByText('Aquí verás el avance de tu grupo')).toBeVisible();

  const company = await visitor(browser);
  await company.goto('/signup');
  await accountType(company, 'Empresa');
  await signUp(company, 'Dirección de Proyectos', EMAIL.company);
  await company.getByLabel('Nombre de la empresa').fill('Industria de los Primeros Días');
  // Companies must give their website; the browser stops the form until it is filled.
  const website = company.getByLabel('Sitio web');
  await company.getByRole('button', { name: 'Guardar y continuar' }).click();
  expect(await website.evaluate((el) => el.matches(':invalid'))).toBe(true);
  await website.fill('https://industria.example');
  // What its first challenge will need to be published is asked here, once.
  await company.getByLabel('Ubicación').fill('Aguascalientes, Ags.');
  await company.getByLabel('Industria').selectOption({ label: 'Manufactura' });
  await company.getByRole('button', { name: 'Guardar y continuar' }).click();
  await expect(nextStep(company)).toContainText('Estamos verificando tu empresa');

  // It can get a challenge ready, not publish it.
  await nextStep(company).getByRole('link', { name: 'Preparar un reto' }).click();
  await company.getByRole('button', { name: /Mejorar un proceso/ }).click();
  for (let i = 0; i < 2; i += 1) await company.getByRole('button', { name: 'Siguiente' }).click();
  await expect(company.getByRole('button', { name: 'Publicar', exact: true })).toHaveCount(0);
  await company.getByRole('button', { name: 'Guardar borrador' }).click();
  await company.waitForURL(/\/challenges\/[0-9a-f-]{36}/);
  challenge = /[0-9a-f-]{36}/.exec(company.url())![0];
  await company.goto('/dashboard');
  await expect(nextStep(company)).toContainText('ya quedó guardado');
});

test('AINDEV verifies both, and the company invites its supervisor and publishes', async ({ browser }) => {
  const aindev = await visitor(browser);
  await aindev.goto('/signup');
  await signUp(aindev, 'Equipo AINDEV', EMAIL.aindev);
  await sql("update public.profiles set role = 'admin', onboarding_completed = true where id = (select id from auth.users where email = $1)", [EMAIL.aindev]);
  await aindev.goto('/dashboard');
  await secondFactor(aindev, EMAIL.aindev);
  await aindev.goto('/dashboard');
  for (const name of ['Universidad de los Primeros Días', 'Industria de los Primeros Días']) {
    await aindev.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: /^Verificar/ }).click();
    await aindev.getByRole('dialog').getByRole('button', { name: /^Verificar/ }).click();
    await expect(aindev.getByRole('button', { name: `Verificar: ${name}` })).toHaveCount(0);
  }

  const company = await signIn(browser, EMAIL.company);
  await expect(nextStep(company)).toContainText('Publica tu reto');
  await company.goto('/organization');
  await company.getByLabel('Correo').fill(EMAIL.supervisor);
  await company.getByRole('button', { name: 'Invitar', exact: true }).click();
  await expect(company.getByText('Invitación registrada')).toBeVisible();

  const supervisor = await visitor(browser, true);
  await supervisor.goto('/signup');
  await accountType(supervisor, 'Empresa');
  await signUp(supervisor, 'Carlos Supervisor', EMAIL.supervisor);
  // The invitation is the only thing to answer: registering another company is folded away.
  await expect(supervisor.getByLabel('Nombre de la empresa')).toBeHidden();
  await supervisor.getByRole('button', { name: 'Aceptar y unirme' }).click();
  await supervisor.getByLabel('Puesto').fill('Jefe de Mejora');
  await supervisor.getByRole('button', { name: 'Guardar y continuar' }).click();
  await secondFactor(supervisor, EMAIL.supervisor);
  await supervisor.goto('/dashboard');
  await expect(nextStep(supervisor)).toContainText('No tienes nada por revisar');

  await company.goto(`/challenges/${challenge}/edit?step=3`);
  await company.getByLabel('Supervisor del reto').selectOption({ label: 'Carlos Supervisor · Supervisor' });
  await company.getByRole('button', { name: 'Guardar cambios' }).click();
  await company.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(company.getByText('Convocatoria abierta').first()).toBeVisible();
  // Nobody has signed up yet: it says so, and what to do about it.
  await expect(company.getByText('Todavía no hay estudiantes que vayan con lo que pides. Comparte el enlace para que llegue a más.')).toBeVisible();
  await expect(company.getByRole('link', { name: 'Ver cómo se ve' })).toHaveAttribute('href', `${app}/retos/${challenge}`);
});

test('a student who gets the challenge by WhatsApp signs up and ends up applying to it', async ({ browser }) => {
  const student = await visitor(browser, true);
  await student.goto(`/retos/${challenge}`);
  await expect(student.getByRole('heading', { level: 1, name: 'Mejora de un proceso que se atora' })).toBeVisible();
  await expect(student.getByText('Carlos Supervisor')).toHaveCount(0); // people stay inside
  await student.getByRole('link', { name: 'Crear mi cuenta y postularme' }).first().click();
  await expect(student.getByText('Crea tu cuenta para postularte a «Mejora de un proceso que se atora»')).toBeVisible();
  await signUp(student, 'Ana Estudiante', EMAIL.student);
  await student.getByLabel('Universidad').selectOption({ label: 'Universidad de los Primeros Días' });
  await student.getByLabel('Carrera').fill('Ingeniería Industrial');
  await student.getByRole('button', { name: 'Siguiente' }).click();
  for (const skill of ['Mapeo de procesos', 'Análisis de datos', 'Comunicación']) await student.locator('label').filter({ hasText: new RegExp(`^${skill}$`) }).first().click();
  await student.getByRole('button', { name: 'Guardar y continuar' }).click();
  await student.waitForURL(`**/challenges/${challenge}`);
  await student.getByLabel('¿Por qué quieres participar?').fill('Quiero mejorar un proceso real y aprender a medir los resultados.');
  await student.getByRole('button', { name: 'Enviar postulación' }).click();
  await expect(student.getByText('Tu postulación')).toBeVisible();
  // No biography, and the home does not send them back to the profile.
  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('La empresa está revisando tu postulación');

  await student.getByRole('button', { name: 'Menú de usuario' }).click();
  await student.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await student.waitForURL((url) => url.pathname === '/');
  await student.goto('/dashboard');
  await expect(student).toHaveURL(/\/login/);
  await student.getByLabel('Correo electrónico').fill(EMAIL.student);
  await student.getByLabel('Contraseña').fill('contraseña-incorrecta');
  await student.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(student.getByText('Correo o contraseña incorrectos', { exact: false })).toBeVisible();
});

test('from being accepted to a credential, through a change the supervisor asks for', async ({ browser }) => {
  const company = await signIn(browser, EMAIL.company);
  await expect(nextStep(company)).toContainText('Ana Estudiante quiere participar');
  await nextStep(company).getByRole('link', { name: 'Ver candidatos' }).click();
  await company.getByRole('button', { name: 'Aceptar y asignar' }).click();
  await expect(company.getByText('el estudiante quedó asignado al reto')).toBeVisible();
  await company.goto('/dashboard');
  await expect(nextStep(company)).toContainText('Ya tienes equipo');

  // The challenge is planned for weeks from now: the student knows since when, and the company can bring it forward.
  const student = await signIn(browser, EMAIL.student, { phone: true });
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Tu reto empieza el');
  await company.goto(`/challenges/${challenge}`);
  await company.getByRole('link', { name: 'Cambiar la fecha' }).click();
  await company.getByLabel('Fecha de inicio').fill(isoDate(0));
  await company.getByRole('button', { name: 'Guardar cambios' }).click();
  await company.getByRole('button', { name: 'Empezar el trabajo' }).click();
  await expect(company.getByText('El trabajo está en curso.')).toBeVisible();

  await student.goto('/dashboard');
  await nextStep(student, 'Tu siguiente paso').getByRole('link', { name: 'Registrar avance' }).click();
  const log = student.getByRole('dialog', { name: 'Registrar avance' });
  await log.getByLabel('Nombre de la tarea').fill('Mapear el proceso actual');
  await log.getByLabel('¿Qué hiciste?').fill('Entrevisté a tres personas y dibujé el proceso paso a paso.');
  await log.getByLabel('Horas').fill('3');
  await log.locator('input[type=file]').setInputFiles({ name: 'mapa.pdf', mimeType: 'application/pdf', buffer: SAMPLE_PDF });
  await log.getByRole('button', { name: 'Guardar y enviar' }).click();
  await expect(log).toBeHidden();
  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Tu supervisor está revisando tus avances');

  const supervisor = await signIn(browser, EMAIL.supervisor, { factor: true });
  await nextStep(supervisor).getByRole('link', { name: 'Revisar' }).click();
  await supervisor.getByRole('radio', { name: 'Pedir cambios' }).click();
  await supervisor.getByPlaceholder('Explica por qué (obligatorio)').fill('Falta indicar cuánto tarda cada paso.');
  await supervisor.getByRole('button', { name: 'Confirmar avance' }).click();
  await supervisor.waitForURL(/done=1/);

  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Carlos Supervisor te pidió un cambio');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Falta indicar cuánto tarda cada paso.');
  await student.getByRole('link', { name: 'Corregir y enviar' }).click();
  const fix = student.getByRole('dialog', { name: 'Subir nueva versión' });
  await fix.locator('input[type=file]').setInputFiles({ name: 'mapa-con-tiempos.pdf', mimeType: 'application/pdf', buffer: SAMPLE_PDF });
  await fix.getByRole('button', { name: 'Guardar y enviar' }).click();
  await expect(fix).toBeHidden();
  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Ya tiene tu evidencia');

  await supervisor.goto('/dashboard');
  await expect(supervisor.getByText('Envió 1 evidencia')).toBeVisible();
  await nextStep(supervisor).getByRole('link', { name: 'Revisar' }).click();
  await expect(supervisor.getByRole('heading', { name: '2. Sus competencias' })).toBeVisible(); // no hours this time, no gap in the numbers
  await supervisor.getByRole('radiogroup', { name: 'Mapeo de procesos' }).getByRole('radio', { name: /^4/ }).click();
  await supervisor.getByRole('radio', { name: /^Sí: terminar/ }).check();
  await supervisor.getByRole('button', { name: 'Confirmar y emitir' }).click();
  await supervisor.waitForURL(/done=1/);

  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Publica tu SkillPass');
  await company.goto('/dashboard');
  await expect(nextStep(company)).toContainText('Ya todos tienen su credencial');

  // Finished without answering, its home asks later how it went, until somebody says so.
  await nextStep(company).getByRole('link', { name: 'Terminar el reto' }).click();
  const finish = company.getByRole('dialog', { name: 'Terminar el reto' });
  await expect(finish.getByText('aún no tiene su credencial')).toHaveCount(0);
  await finish.getByRole('button', { name: 'Terminar el reto' }).click();
  await expect(company.getByText('Reto terminado.')).toBeVisible();
  await company.goto('/dashboard');
  await expect(nextStep(company)).toContainText('¿Cómo te fue con «Mejora de un proceso que se atora»?');
  await nextStep(company).getByRole('link', { name: 'Contar cómo me fue' }).click();
  const told = company.locator('#resultado');
  await told.getByRole('group', { name: '¿Te sirvió el resultado?' }).getByText('Sí', { exact: true }).click();
  await told.getByLabel('¿Qué cambió en tu empresa?').fill('Ya sabemos en qué paso se pierde el tiempo.');
  await told.getByLabel(/AINDEV puede citar/).check();
  await told.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(company.getByText('Gracias por contarnos cómo te fue.')).toBeVisible();
  await company.goto('/dashboard');
  await expect(nextStep(company)).toContainText('Todo al día');

  await student.goto(`/workspace/${challenge}`);
  await expect(student.getByText('«Ya sabemos en qué paso se pierde el tiempo.»')).toBeVisible();
  const aindev = await signIn(browser, EMAIL.aindev, { factor: true });
  await aindev.goto('/notifications');
  await expect(aindev.getByText(/contó cómo le fue con «Mejora de un proceso que se atora»/)).toBeVisible();
  await aindev.goto('/admin/outcomes');
  await expect(aindev.getByRole('article')).toContainText('«Ya sabemos en qué paso se pierde el tiempo.»');

  // Shared, it says whose it is and what they did.
  const [{ code }] = await sql('select code from public.credentials');
  const shared = await (await fetch(`${app}/verify/${code}`, { headers: { 'user-agent': 'WhatsApp/2.23', 'accept-language': 'en-US' } })).text();
  expect(shared).toContain('<meta property="og:title" content="Ana Estudiante completó «Mejora de un proceso que se atora»"/>');
  const image = await fetch(`${app}/og/verify/${code}`);
  expect([image.status, image.headers.get('content-type')]).toEqual([200, 'image/png']);
});

test('a company that had never heard of SkillPass opens the credential and ends up giving her a job', async ({ browser }) => {
  const [{ code }] = await sql('select code from public.credentials');
  const recruiter = await visitor(browser, true);
  await recruiter.goto(`/verify/${code}`);
  await recruiter.getByRole('link', { name: 'Quiero entrevistar a Ana' }).click();
  await expect(recruiter.getByRole('heading', { level: 1, name: 'Pídele una entrevista a Ana' })).toBeVisible();
  await recruiter.getByRole('link', { name: 'Registrar mi empresa' }).click();
  await expect(recruiter.getByText('Registra tu empresa para pedirle una entrevista a Ana.')).toBeVisible();
  await signUp(recruiter, 'Dirección General', EMAIL.recruiter);
  await expect(recruiter.getByText('Al terminar le pides la entrevista a Ana.')).toBeVisible();
  await recruiter.getByLabel('Nombre de la empresa').fill('Empresa que Llega');
  await recruiter.getByLabel('Sitio web').fill('https://llega.example');
  await recruiter.getByLabel('Ubicación').fill('Aguascalientes, Ags.');
  await recruiter.getByLabel('Industria').selectOption({ label: 'Manufactura' });
  await recruiter.getByRole('button', { name: 'Guardar y continuar' }).click();

  // Back where it was, it leaves the request written: AINDEV has to say who this company is first.
  await recruiter.waitForURL(`**/entrevista/${code}`);
  await expect(recruiter.getByText('AINDEV todavía está verificando a Empresa que Llega.')).toBeVisible();
  await recruiter.getByText('Empleo', { exact: true }).click();
  await recruiter.getByLabel('¿Para qué puesto o proyecto?').fill('Analista de procesos');
  await recruiter.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(recruiter.getByText('Guardamos tu solicitud. Ana la recibe en cuanto AINDEV confirme tu empresa.')).toBeVisible();
  await recruiter.goto('/dashboard');
  await expect(nextStep(recruiter)).toContainText('Ya guardamos tu solicitud para Ana.');
  const student = await signIn(browser, EMAIL.student, { phone: true });
  await student.goto('/interviews');
  await expect(student.getByText('Todavía no te piden una entrevista')).toBeVisible();

  // AINDEV hears of it, and the notice leads to that company.
  const aindev = await signIn(browser, EMAIL.aindev, { factor: true });
  await aindev.goto('/notifications');
  await expect(aindev.getByText('Empresa que Llega se registró y espera que la verifiques.')).toBeVisible();
  await aindev.getByText('Empresa que Llega quiere entrevistar a Ana Estudiante. Verifica la empresa para que le llegue.').click();
  await aindev.waitForURL(/\/dashboard#/);
  await expect(aindev.getByRole('listitem').filter({ hasText: 'Empresa que Llega' }).first()).toContainText('Quiere entrevistar a 1 estudiante');
  await aindev.getByRole('button', { name: 'Verificar: Empresa que Llega' }).click();
  await aindev.getByRole('dialog').getByRole('button', { name: /^Verificar/ }).click();
  await expect(aindev.getByRole('button', { name: 'Verificar: Empresa que Llega' })).toHaveCount(0);

  await student.goto('/dashboard');
  await expect(nextStep(student, 'Tu siguiente paso')).toContainText('Empresa que Llega quiere entrevistarte');
  await nextStep(student, 'Tu siguiente paso').getByRole('link', { name: 'Ver la solicitud' }).click();
  await expect(student.getByText(EMAIL.recruiter)).toHaveCount(0);
  await student.getByLabel('Tu respuesta').fill('Puedo el jueves.');
  await student.getByRole('button', { name: 'Aceptar y compartir mi correo' }).click();
  await expect(student.getByText(EMAIL.recruiter)).toBeVisible();

  await recruiter.goto('/dashboard');
  await expect(nextStep(recruiter)).toContainText('Ana aceptó tu entrevista');
  await nextStep(recruiter).getByRole('link', { name: 'Ver su correo' }).click();
  await expect(recruiter.getByText(EMAIL.student)).toBeVisible();
  await expect(recruiter.getByText('«Puedo el jueves.»')).toBeVisible();
  await recruiter.getByRole('button', { name: 'Se incorpora' }).click();
  await expect(recruiter.getByText('Gracias por contarnos.')).toBeVisible();
  await student.goto('/interviews');
  await expect(student.getByText('Empresa que Llega te aceptó. ¡Felicidades!')).toBeVisible();
  await aindev.goto('/admin/outcomes?tab=interviews');
  await expect(aindev.getByText('Empresa que Llega quiere entrevistar a Ana Estudiante')).toBeVisible();
  await expect(aindev.getByText('Lo dijo la empresa')).toBeVisible();

  // With her job, she stops taking requests and notices: the credential stays valid, without the button.
  await student.goto('/my-skillpass?tab=privacy');
  await student.getByLabel('Recibir solicitudes de entrevista').uncheck();
  await student.getByLabel('Avisarme de los retos que van conmigo').uncheck();
  await student.getByRole('button', { name: 'Guardar' }).click();
  await expect(student.getByText('Guardado').first()).toBeVisible();
  await recruiter.goto(`/verify/${code}`);
  await expect(recruiter.getByRole('heading', { name: 'Credencial válida' })).toBeVisible();
  await expect(recruiter.getByRole('link', { name: 'Quiero entrevistar a Ana' })).toHaveCount(0);
});

test('somebody who was waiting for a challenge hears of the one that suits them', async ({ browser }) => {
  const waiting = await visitor(browser, true);
  await waiting.goto('/signup');
  await signUp(waiting, 'Beto Espera', EMAIL.waiting);
  await waiting.getByLabel('Carrera').fill('Ingeniería Industrial');
  await waiting.getByRole('button', { name: 'Siguiente' }).click();
  await expect(waiting.getByText('te avisamos cuando se abre uno', { exact: false })).toBeVisible();
  for (const skill of ['Mapeo de procesos', 'Comunicación', 'Resolución de problemas']) await waiting.locator('label').filter({ hasText: new RegExp(`^${skill}$`) }).first().click();
  await waiting.getByRole('button', { name: 'Guardar y continuar' }).click();
  await waiting.waitForURL(/\/(dashboard|challenges)/);
  await waiting.goto('/dashboard');
  await expect(nextStep(waiting, 'Tu siguiente paso')).toContainText('Elige tu primer reto');

  const company = await signIn(browser, EMAIL.company);
  await company.goto('/challenges/new');
  await company.getByRole('button', { name: /Mejorar un proceso/ }).click();
  await company.getByLabel('Nombre del reto').fill('Menos filas en el almacén');
  for (let i = 0; i < 2; i += 1) await company.getByRole('button', { name: 'Siguiente' }).click();
  await company.getByLabel('Supervisor del reto').selectOption({ label: 'Carlos Supervisor · Supervisor' });
  await company.getByRole('button', { name: 'Publicar', exact: true }).click();
  // Ana has what it asks for too, but she turned the notices off.
  await expect(company.getByText('Avisamos a un estudiante que va con este reto.')).toBeVisible();
  await expect(company.locator('main')).not.toContainText('Beto');

  await waiting.goto('/dashboard');
  await expect(nextStep(waiting, 'Tu siguiente paso')).toContainText('«Menos filas en el almacén» va contigo');
  await expect(nextStep(waiting, 'Tu siguiente paso')).toContainText('Es un reto de Industria de los Primeros Días. Tienes las 3 competencias que pide.');
  await waiting.goto('/notifications');
  await waiting.getByText('Hay un reto que va contigo: «Menos filas en el almacén», de Industria de los Primeros Días.').click();
  await expect(waiting.getByRole('heading', { level: 1, name: 'Menos filas en el almacén' })).toBeVisible();
  await waiting.getByLabel('¿Por qué quieres participar?').fill('Trabajé un verano en un almacén y sé dónde se forman las filas.');
  await waiting.getByRole('button', { name: 'Enviar postulación' }).click();
  await expect(waiting.getByText('Tu postulación')).toBeVisible();
  await company.reload();
  await expect(company.getByText('Avisamos a un estudiante que va con este reto. Ya se postuló uno.')).toBeVisible();

  // AINDEV sees both calls: this one, and the one that opened when there was nobody.
  const aindev = await signIn(browser, EMAIL.aindev, { factor: true });
  await aindev.goto('/admin/outcomes?tab=calls');
  await expect(aindev.getByRole('listitem').filter({ hasText: 'Menos filas en el almacén' })).toContainText('1 aviso · 1 postulación');
  await expect(aindev.getByRole('listitem').filter({ hasText: 'Mejora de un proceso que se atora' })).toContainText('Sin estudiantes');
});

test('nobody found an error on the way', () => {
  // A wrong password answers in the form; nothing else may fail.
  expect(errors.flat()).toEqual([]);
});
