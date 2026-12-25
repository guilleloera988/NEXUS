import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { enterDemo, watchConsole } from './helpers';

/*
 * What a link says of itself when it is sent on WhatsApp or posted on LinkedIn, and what whoever opens it finds. The
 * robots that draw those previews carry their own language and obey robots.txt.
 */
const robot = { 'user-agent': 'WhatsApp/2.23.20.0', 'accept-language': 'en-US,en;q=0.9' };
async function preview(request: APIRequestContext, url: string) {
  const html = await (await request.get(url, { headers: robot })).text();
  const meta = (name: string) => new RegExp(`<meta property="og:${name}" content="([^"]*)"`).exec(html)?.[1].replaceAll('&amp;', '&') ?? null;
  return { title: meta('title'), description: meta('description'), image: meta('image') };
}

test('whoever gets a challenge without having an account reads it and knows how to apply', async ({ page, browser, request }) => {
  const errors = watchConsole(page);
  await enterDemo(page, 'student');
  await page.goto('/challenges');
  await page.getByRole('link', { name: /Análisis del alta de proveedores/ }).first().click();
  await page.waitForURL(/\/challenges\/[0-9a-f-]{36}/);
  const title = (await page.getByRole('heading', { level: 1 }).textContent())!;
  const message = decodeURIComponent((await page.getByRole('link', { name: 'Compartir por WhatsApp' }).getAttribute('href'))!);
  const link = /https?:\S+\/retos\/[0-9a-f-]{36}\?demo=\S+/.exec(message.replace('https://wa.me/?text=', ''))![0];
  // A confidential one is not for strangers: there is nothing to share.
  await page.goto('/challenges');
  await page.getByRole('link', { name: /Prototipo para medir el consumo de energía/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: /Prototipo/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Compartir por WhatsApp' })).toHaveCount(0);

  const stranger = await (await browser.newContext({ locale: 'es-MX' })).newPage();
  errors.push(...watchConsole(stranger));
  await stranger.goto(link);
  await expect(stranger.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(stranger.getByText('Quedan', { exact: false }).or(stranger.getByText('Queda 1 lugar')).first()).toBeVisible();
  const id = /[0-9a-f-]{36}/.exec(link)![0];
  await expect(stranger.getByRole('link', { name: 'Crear mi cuenta y postularme' }).first()).toHaveAttribute('href', `/signup?type=student&challenge=${id}`);
  await expect(stranger.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', `/login?next=${encodeURIComponent(`/challenges/${id}`)}`);

  const shared = await preview(request, link);
  expect(shared.title).toBe(`Reto: ${title}`);
  const image = await request.get(shared.image!);
  expect([image.status(), image.headers()['content-type'], image.headers()['cache-control']]).toEqual([200, 'image/png', 'private, no-store']);
  expect(errors).toEqual([]);
});

test('a credential, a page and the front page say whose they are; a code that does not exist says nothing', async ({ page, request }) => {
  await enterDemo(page, 'student');
  await page.goto('/my-skillpass');
  const online = (await page.getByRole('link', { name: 'Ver en línea' }).first().getAttribute('href'))!;
  const credential = await preview(request, online);
  expect(credential.title).toMatch(/^María Torres completó «.+»$/);
  expect(credential.description).toMatch(/^[\d.]+ horas confirmadas por .+\. Abre el enlace para comprobar la credencial\.$/);
  expect((await request.get(credential.image!)).headers()['content-type']).toBe('image/png');

  // In Spanish whatever language the robot asks for: it says nothing of who will read it.
  const site = await preview(request, '/');
  expect(site.title).toContain('Demuestra lo que sabes hacer');
  expect((await preview(request, '/?soy=empresa')).image).toContain('/og/home/empresa');
  expect((await preview(request, '/verify/SKP-2026-0000-0000')).title).toBe(site.title);
  for (const audience of ['estudiante', 'empresa', 'universidad']) expect((await request.get(`/og/home/${audience}`)).status()).toBe(200);
});

test('search engines stay out of credentials and preview robots may read them', async ({ request }) => {
  const rules = (await (await request.get('/robots.txt')).text()).split(/\n\s*\n/);
  const everyone = rules.find((r) => /User-Agent: \*/i.test(r))!;
  for (const path of ['/verify/', '/skillpass/', '/retos/', '/dashboard']) expect(everyone).toContain(`Disallow: ${path}`);
  const linkedIn = rules.find((r) => /LinkedInBot/.test(r))!;
  expect(linkedIn).not.toContain('Disallow: /verify/');
  expect(linkedIn).toContain('Disallow: /dashboard');
});

test('the pictures carry their typefaces and drawings to the published site', () => {
  // Here every file of the project is at hand; a published function only has the ones its build wrote down.
  const needed = [...readdirSync('src/app/og/fonts').filter((f) => f.endsWith('.ttf')).map((f) => `src/app/og/fonts/${f}`), 'public/brand/skillpass-mark-128.png', 'public/brand/celda-oro.svg'].map((f) => resolve(f));
  expect(needed.length).toBeGreaterThan(3);
  for (const route of ['retos/[id]', 'verify/[code]', 'skillpass/[slug]', 'join/[token]']) {
    const trace = `.next/server/app/og/${route}/route.js.nft.json`;
    const carried = (JSON.parse(readFileSync(trace, 'utf8')) as { files: string[] }).files.map((f) => resolve(dirname(trace), f));
    expect(needed.filter((f) => !carried.includes(f)), route).toEqual([]);
  }
});
