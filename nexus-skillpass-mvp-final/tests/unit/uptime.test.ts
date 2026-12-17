import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkSite, duration, githubClient, mentions, plan, run, SITES } from '../../scripts/uptime.mjs';

type Reply = { status: number; body: string } | 'timeout' | 'refused';
type Calls = { url: string; method: string; body?: unknown }[];

const HEALTHY = { status: 200, body: JSON.stringify({ status: 'ok', database: 'ok', release: 'abc1234' }) };
const HOME = { status: 200, body: '<!doctype html><title>SkillPass · AINDEV</title>' };
const site = { key: 'produccion', name: 'Producción', url: 'https://skillpass.example', certificate: true };
const demo = { key: 'demo', name: 'Demo pública', url: 'https://demo.example', certificate: false };

/** A fetch that answers from a table of URL → replies (the last reply repeats). */
function fakeFetch(table: Record<string, Reply[]>, calls: Calls = []) {
  const seen = new Map<string, number>();
  return async (url: string, init: { method?: string; body?: string } = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const replies = table[url];
    if (!replies) throw new Error(`unexpected request ${url}`);
    const n = seen.get(url) ?? 0;
    seen.set(url, n + 1);
    const reply = replies[Math.min(n, replies.length - 1)];
    if (reply === 'timeout') throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    if (reply === 'refused') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    return new Response(reply.body, { status: reply.status });
  };
}

const sites = (h: Reply[], home: Reply[] = [HOME], s = site) => ({ [`${s.url}/api/health`]: h, [`${s.url}/`]: home });
const quiet = () => undefined;
const text = (action: object, key: 'body' | 'comment') => (action as Record<string, string | undefined>)[key] ?? '';
const NOW = new Date('2026-12-05T18:00:00Z');

describe('checkSite', () => {
  it('passes when health and database answer and the home page renders', async () => {
    const out = await checkSite(site, fakeFetch(sites([HEALTHY])));
    expect(out.ok).toBe(true);
    expect(out.release).toBe('abc1234');
    expect(out.results.map((r: { detail: string }) => r.detail)).toEqual(['HTTP 200 · base de datos: ok', 'HTTP 200']);
  });

  it('fails on a degraded database, a missing page, a timeout or a refused connection', async () => {
    const degraded = await checkSite(site, fakeFetch(sites([{ status: 503, body: JSON.stringify({ status: 'degraded', database: 'error' }) }])));
    expect(degraded.ok).toBe(false);
    expect(degraded.results[0].detail).toBe('HTTP 503 · base de datos: error');
    const blank = await checkSite(site, fakeFetch(sites([HEALTHY], [{ status: 200, body: '<html>Parked domain</html>' }])));
    expect(blank).toMatchObject({ ok: false });
    expect(blank.results[1].detail).toBe('HTTP 200 · sin la página esperada');
    const slow = await checkSite(site, fakeFetch(sites(['timeout'], ['refused'])));
    expect(slow.results.map((r: { detail: string }) => r.detail)).toEqual(['sin respuesta en 15 s', 'no se pudo conectar (ECONNREFUSED)']);
    const notJson = await checkSite(site, fakeFetch(sites([{ status: 200, body: '<html>' }])));
    expect(notJson.results[0].detail).toBe('HTTP 200 · respuesta no es JSON');
    // A release older than the database report passes on its status alone; a database it reports as down never does.
    const older = await checkSite(site, fakeFetch(sites([{ status: 200, body: '{"status":"ok"}' }])));
    expect(older).toMatchObject({ ok: true });
    expect(older.results[0].detail).toBe('HTTP 200 · sin estado de la base de datos');
    expect((await checkSite(site, fakeFetch(sites([{ status: 200, body: '{"status":"ok","database":"error"}' }])))).ok).toBe(false);
  });
});

describe('run and plan', () => {
  it('does nothing while everything is up, and warns about a certificate close to expiring', async () => {
    const sleeps: number[] = [];
    const up = await run({ sites: [site, demo], fetchImpl: fakeFetch({ ...sites([HEALTHY]), ...sites([HEALTHY], [HOME], demo) }), sleep: async (ms: number) => { sleeps.push(ms); },
      certificate: async () => 60, now: () => NOW, log: quiet });
    expect(up.problems).toEqual([]);
    expect(up.actions).toEqual([]);
    expect(sleeps).toEqual([]);
    const expiring = await run({ sites: [site, demo], fetchImpl: fakeFetch({ ...sites([HEALTHY]), ...sites([HEALTHY], [HOME], demo) }), sleep: async () => undefined,
      certificate: async () => 9, now: () => NOW, log: quiet, mention: '@owner' });
    expect(expiring.actions).toMatchObject([{ type: 'open', title: 'El certificado de skillpass.example vence en 9 días' }]);
    expect(text(expiring.actions[0], 'body')).toContain('<!-- skillpass-uptime:cert:produccion -->');
  });

  it('retries a failing site twice before opening an issue that names the failure', async () => {
    const sleeps: number[] = [];
    const down = await run({ sites: [site], fetchImpl: fakeFetch(sites(['refused'])), sleep: async (ms: number) => { sleeps.push(ms); },
      certificate: async () => 60, now: () => NOW, log: quiet, mention: '@owner', docs: 'https://docs.example/§10' });
    expect(sleeps).toEqual([20_000, 40_000]);
    expect(down.actions).toHaveLength(1);
    const [open] = down.actions;
    expect(open).toMatchObject({ type: 'open', title: 'Caída: Producción (skillpass.example) no responde' });
    const body = text(open, 'body');
    expect(body).toContain('falló 3 veces seguidas');
    expect(body).toContain('| `/api/health` | ❌ no se pudo conectar (ECONNREFUSED)');
    expect(body).toContain('https://docs.example/§10');
    expect(body).toContain('cc @owner');
    expect(body).toContain('<!-- skillpass-uptime:down:produccion -->');

    // A blip that recovers on the retry opens nothing.
    const blip = await run({ sites: [site], fetchImpl: fakeFetch(sites(['timeout', HEALTHY])), sleep: async () => undefined, certificate: async () => 60, now: () => NOW, log: quiet });
    expect(blip.actions).toEqual([]);
  });

  it('refreshes an open issue while the problem lasts and closes it when the site is back', async () => {
    const openIssue = { number: 7, title: 'Caída', body: 'texto\n<!-- skillpass-uptime:down:produccion -->', created_at: '2026-12-05T17:15:00Z' };
    const manual = { number: 8, title: 'Revisar a mano', body: 'Sin clave', created_at: '2026-12-01T00:00:00Z' };
    const github = { listOpen: async () => [openIssue, manual], apply: async () => undefined };
    const still = await run({ sites: [site], fetchImpl: fakeFetch(sites([{ status: 502, body: 'Bad gateway' }])), sleep: async () => undefined,
      certificate: async () => 60, now: () => NOW, log: quiet, github });
    expect(still.actions).toMatchObject([{ type: 'update', number: 7 }]);
    const back = await run({ sites: [site], fetchImpl: fakeFetch(sites([HEALTHY])), sleep: async () => undefined, certificate: async () => 60, now: () => NOW, log: quiet, github });
    expect(back.actions).toHaveLength(1);
    expect(back.actions[0]).toMatchObject({ type: 'close', number: 7 });
    expect(text(back.actions[0], 'comment')).toContain('✅ **Producción** volvió a responder');
    expect(text(back.actions[0], 'comment')).toContain('el aviso duró unos 45 min');
  });

  it('closes a certificate warning once renewed, and leaves issues without a key alone', () => {
    const actions = plan([{ number: 3, body: '<!-- skillpass-uptime:cert:produccion -->', created_at: '2026-12-01T00:00:00Z' }, { number: 4, body: 'manual', created_at: '2026-12-01T00:00:00Z' }],
      [], { now: NOW, sites: [site], observed: [] });
    expect(actions).toEqual([{ type: 'close', number: 3, comment: expect.stringContaining('El certificado ya se renovó') }]);
  });
});

describe('GitHub client and helpers', () => {
  it('creates the label once, opens, updates and closes issues', async () => {
    const calls: Calls = [];
    const api = 'https://api.github.example';
    const fetchImpl = async (url: string, init: { method?: string; body?: string } = {}) => {
      calls.push({ url: url.replace(`${api}/repos/o/r`, ''), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
      if (url.endsWith('/labels')) return new Response('{"message":"Validation Failed"}', { status: 422 });
      if (url.includes('/issues?')) return new Response(JSON.stringify([{ number: 1, title: 't', body: null, created_at: 'x' }, { number: 2, pull_request: {}, title: 'pr' }]), { status: 200 });
      return new Response('{}', { status: 201 });
    };
    const gh = githubClient({ token: 'token', repository: 'o/r', fetchImpl, api });
    expect(await gh.listOpen()).toEqual([{ number: 1, title: 't', body: '', created_at: 'x' }]);
    await gh.apply({ type: 'open', title: 'A', body: 'B' });
    await gh.apply({ type: 'open', title: 'C', body: 'D' });
    await gh.apply({ type: 'update', number: 5, title: 'E', body: 'F' });
    await gh.apply({ type: 'close', number: 5, comment: 'G' });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /issues?state=open&labels=uptime&per_page=100', 'POST /labels', 'POST /issues', 'POST /issues', 'PATCH /issues/5', 'POST /issues/5/comments', 'PATCH /issues/5',
    ]);
    expect(calls[2].body).toEqual({ title: 'A', body: 'B', labels: ['uptime'] });
    expect(calls.at(-1)?.body).toEqual({ state: 'closed', state_reason: 'completed' });
  });

  it('reports GitHub failures instead of hiding them', async () => {
    const gh = githubClient({ token: 't', repository: 'o/r', fetchImpl: async () => new Response('Bad credentials', { status: 401 }) });
    await expect(gh.listOpen()).rejects.toThrow('GitHub GET /issues: HTTP 401 Bad credentials');
  });

  it('formats durations and mentions', () => {
    expect([duration(30_000), duration(14 * 60_000), duration(60 * 60_000), duration(125 * 60_000)]).toEqual(['unos 1 min', 'unos 14 min', '1 h', '2 h 5 min']);
    expect(mentions('', 'guille')).toBe('@guille');
    expect(mentions('@ana, luis ,bad name,ana', 'owner')).toBe('@ana @luis');
    expect(mentions(undefined, undefined)).toBe('');
  });

  it('watches production and the public demo', () => {
    expect(SITES.map((s: { url: string }) => s.url)).toEqual(['https://skillpass.aindev.com.mx', 'https://skillpass-demo.vercel.app']);
  });
});

describe('command line (--dry-run against a local server)', () => {
  let server: Server;
  let url = '';
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/api/health') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ status: 'ok', database: 'ok', release: 'local1' }));
      return res.writeHead(200, { 'content-type': 'text/html' }).end('<title>SkillPass</title>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('checks the sites it is given and touches nothing', async () => {
    const { stdout } = await promisify(execFile)('node', ['scripts/uptime.mjs', '--dry-run'], {
      env: { ...process.env, UPTIME_SITES: JSON.stringify([{ key: 'local', name: 'Local', url }]), GITHUB_TOKEN: 'unused', GITHUB_REPOSITORY: 'o/r' },
    });
    expect(stdout).toContain(`OK   Local ${url} (versión local1): /api/health HTTP 200 · base de datos: ok`);
    expect(stdout).not.toContain('abrir');
  });
});
