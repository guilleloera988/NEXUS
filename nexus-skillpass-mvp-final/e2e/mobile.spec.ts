import { expect, test, type Page } from '@playwright/test';
import { enterDemo, watchConsole, type Persona } from './helpers';

/**
 * How much wider than the screen the page is. Never against window.innerWidth: on an emulated phone it grows with the
 * content, so the difference is always 0 (that hid several overflows until the rehearsal of December 2026).
 */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function expectNoHorizontalScroll(page: Page) {
  expect(await overflow(page), `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(1);
}
async function expectPagesToFit(page: Page, paths: string[]) {
  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
}

test('the width check notices content wider than the phone', async ({ page }) => {
  await page.goto('/help');
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await page.evaluate(() => { document.body.append(Object.assign(document.createElement('div'), { textContent: 'x', style: 'width: 640px' })); });
  expect(await overflow(page)).toBeGreaterThan(100);
});

test('public pages are usable on a phone', async ({ page }) => {
  const errors = watchConsole(page);
  await expectPagesToFit(page, ['/', '/?soy=empresa', '/?soy=universidad', '/demo', '/login', '/signup', '/signup/check-email?pending=1', '/verify', '/competencies', '/help', '/help#company']);
  expect(errors).toEqual([]);
});

test('a returning visitor can sign in from the phone header', async ({ page }) => {
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Crear cuenta' })).toBeVisible();
  await header.getByRole('link', { name: 'Entrar', exact: true }).click();
  await page.waitForURL('**/login');
});

const CHALLENGE = '40000000-0000-4000-8000-000000000001'; // Automatización del proceso comercial
const workspace = (...tabs: string[]) => tabs.map((tab) => `/workspace/${CHALLENGE}?tab=${tab}`);
const SCREENS: Record<Persona, string[]> = {
  student: ['/dashboard', '/challenges', `/challenges/${CHALLENGE}`, '/challenges?scope=participating', ...workspace('overview', 'progress', 'tasks', 'validation'),
    ...['credentials', 'competencies', 'privacy'].map((tab) => `/my-skillpass?tab=${tab}`), '/my-skillpass/constancia', '/profile', '/profile/data', '/notifications'],
  company: ['/dashboard', '/challenges?scope=mine', '/challenges/new', ...['overview', 'candidates', 'team', 'history'].map((tab) => `/challenges/${CHALLENGE}?tab=${tab}`),
    ...workspace('overview', 'progress'), '/validations', '/talent', '/organization'],
  supervisor: ['/dashboard', '/validations', ...workspace('progress', 'validation'), '/profile/data'],
  university: ['/dashboard', '/pilot', '/organization'],
  admin: ['/dashboard', ...['users', 'organizations', 'challenges', 'evidence', 'vath', 'credentials', 'incidents', 'audit', 'errors'].map((section) => `/admin/${section}`)],
};
for (const [persona, paths] of Object.entries(SCREENS) as [Persona, string[]][]) {
  test(`every ${persona} screen fits a phone`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchConsole(page);
    await enterDemo(page, persona);
    await expectPagesToFit(page, paths);
    expect(errors).toEqual([]);
  });
}

/** The whole menu is in sight, from the top of the screen to the bottom: a click alone also works on a strip of it. */
async function expectMenuInSight(page: Page) {
  const nav = page.locator('#mobile-nav');
  await expect(nav).toBeVisible();
  const { height } = page.viewportSize()!;
  const box = (await nav.boundingBox())!;
  expect({ top: box.y, bottom: box.y + box.height }).toEqual({ top: 0, bottom: height });
  const links = await nav.getByRole('link').all();
  expect(links.length).toBeGreaterThan(5);
  for (const link of links) await expect(link).toBeInViewport({ ratio: 1 });
}

test('every role sees its whole menu on a phone, also far down a page', async ({ page }) => {
  test.setTimeout(240_000);
  for (const persona of Object.keys(SCREENS) as Persona[]) {
    await enterDemo(page, persona);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expectMenuInSight(page);
    await page.locator('#mobile-nav').getByRole('button', { name: 'Cerrar menú' }).click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expectMenuInSight(page);
    await page.keyboard.press('Escape');
    // The person's own menu, at the other end of the header.
    await page.getByRole('button', { name: 'Menú de usuario' }).click();
    for (const item of await page.getByRole('menuitem').all()) await expect(item).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
  }
});

test('the menu works on a phone', async ({ page }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  const nav = page.locator('#mobile-nav');
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Mi SkillPass' }).click();
  await expect(page).toHaveURL(/\/my-skillpass/);
  await expect(nav).toBeHidden();

  // The menu is a modal dialog: focus moves in, the page behind does not scroll, Escape closes it and focus returns.
  const menuButton = page.getByRole('button', { name: 'Abrir menú' });
  await menuButton.click();
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();
  await expect(menuButton).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  expect(errors).toEqual([]);
});

test('an hours certificate and the forms of the workspace fit a phone', async ({ page }) => {
  // Issues a certificate and the embedded DEMO isolates it; never write to the shared Supabase demo.
  test.skip(!!process.env.E2E_SUPABASE, 'writes data: embedded DEMO only');
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  for (const [tab, button] of [['tasks', 'Nueva tarea'], ['progress', 'Agregar evidencia'], ['progress', 'Registrar avance']]) {
    await page.goto(`/workspace/${CHALLENGE}?tab=${tab}`);
    await page.getByRole('button', { name: button }).first().click();
    const dialog = page.getByRole('dialog', { name: button });
    await expect(dialog.getByRole('button', { name: /^Guardar/ }).first()).toBeAttached();
    expect(await dialog.evaluate((d) => d.firstElementChild!.scrollWidth - d.firstElementChild!.clientWidth), button).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
  }
  await page.goto('/my-skillpass/constancia');
  await page.getByRole('button', { name: 'Emitir constancia' }).click();
  await page.waitForURL(/\/verify\/CST-/);
  await expect(page.getByRole('heading', { name: 'Constancia vigente' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  expect(errors).toEqual([]);
});

test('the bar at the bottom leads to the main screens and never covers the button that saves', async ({ page }) => {
  test.skip(!!process.env.E2E_SUPABASE, 'embedded DEMO only');
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  const bar = page.getByRole('navigation', { name: 'Accesos rápidos' });
  for (const [name, heading] of [['Explorar', 'Explorar retos'], ['Mis retos', 'Mis retos'], ['SkillPass', 'Mi SkillPass'], ['Inicio', 'Hola, María']]) {
    await bar.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(bar.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  }
  // The person one is seeing the demo as stays in sight, also the last ones of the row.
  await enterDemo(page, 'university');
  await expect(page.getByRole('region', { name: 'Demo · datos ficticios' }).getByRole('button', { name: 'Universidad' })).toBeInViewport({ ratio: 1 });

  // Both bars at the foot of the screen, one over the other: the one that saves is whole.
  await enterDemo(page, 'supervisor');
  await page.goto('/validations');
  await page.getByRole('link', { name: /^Revisar/ }).first().click();
  const confirm = page.getByRole('button', { name: 'Confirmar avance' });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  const [a, b] = [(await confirm.boundingBox())!, (await bar.boundingBox())!];
  expect(a.y + a.height).toBeLessThanOrEqual(b.y);
  expect(errors).toEqual([]);
});
