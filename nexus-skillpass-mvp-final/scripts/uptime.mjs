#!/usr/bin/env node
/*
 * SkillPass uptime check (docs/DEPLOYMENT.md §10), the backup to the external monitor (Better Stack, every 3 minutes).
 * GitHub Actions runs it on a schedule (.github/workflows/skillpass-uptime.yml), outside Vercel and Supabase, so it still
 * speaks when they do not. The schedule asks for every 15 minutes, but GitHub starts scheduled runs late and drops many
 * (about twice a day in December 2026). It also watches the TLS certificate, which the monitor's free plan does not.
 *
 * Each site passes when GET /api/health answers 200 with status "ok" and database "ok" (a release older than the
 * database report passes on status alone), and GET / answers 200 with the app's page, each within 15 s. A site that fails is checked twice more (20 and 40 s later) before it counts as down.
 * Sites on their own domain also get their TLS certificate checked: fewer than 14 days left is a warning.
 *
 * Alerts are GitHub issues labeled "uptime", one per problem, recognized by a hidden key in their body. A new problem
 * opens one (GitHub e-mails the people mentioned in it and whoever watches the repository); while it lasts the body is
 * refreshed without notifying anyone; when it goes away the issue gets a closing comment and is closed.
 *
 * Without GITHUB_TOKEN and GITHUB_REPOSITORY, or with --dry-run, it only prints what it would do.
 *   node scripts/uptime.mjs [--dry-run]   UPTIME_SITES='[{"key":"x","name":"X","url":"https://…"}]' overrides the sites.
 */
/**
 * @typedef {(url: string, init?: { method?: string, headers?: Record<string, string>, body?: string, redirect?: RequestRedirect, signal?: AbortSignal }) => Promise<Response>} FetchLike
 * @typedef {{ key: string, name: string, url: string, certificate?: boolean }} Site
 * @typedef {{ check: string, ok: boolean, ms: number, detail: string }} CheckResult
 * @typedef {{ ok: boolean, results: CheckResult[], release: string | null }} Attempt
 * @typedef {Attempt & { site: Site, tries: number, certificateDays?: number | null }} Observed
 * @typedef {{ key: string, title: string, body: string }} Problem
 * @typedef {{ number: number, title?: string, body: string, created_at: string }} OpenIssue
 * @typedef {{ type: 'open', title: string, body: string } | { type: 'update', number: number, title: string, body: string } | { type: 'close', number: number, comment: string }} Action
 * @typedef {{ listOpen(): Promise<OpenIssue[]>, apply(action: Action): Promise<unknown> }} IssueClient
 */
import { appendFileSync } from 'node:fs';
import tls from 'node:tls';
import { pathToFileURL } from 'node:url';

export const LABEL = 'uptime';
/** @type {Site[]} */
export const SITES = [
  { key: 'produccion', name: 'Producción', url: 'https://skillpass.aindev.com.mx', certificate: true },
  { key: 'demo', name: 'Demo pública', url: 'https://skillpass-demo.vercel.app', certificate: false },
];
const TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [20_000, 40_000];
const CERT_WARN_DAYS = 14;
const MARKER = /<!-- skillpass-uptime:([a-z0-9:-]+) -->/;
const marker = (key) => `<!-- skillpass-uptime:${key} -->`;

const when = (date) => new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(date);
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

/** "unos 15 min", "2 h 5 min": how long a problem lasted. */
export function duration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `unos ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** @param {string} url @param {FetchLike} fetchImpl @returns {Promise<{ status: number, body?: string, error?: string, ms: number }>} */
async function timedFetch(url, fetchImpl) {
  const started = Date.now();
  try {
    const res = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'skillpass-uptime (GitHub Actions)', 'cache-control': 'no-cache' },
    });
    return { status: res.status, body: await res.text(), ms: Date.now() - started };
  } catch (error) {
    const reason = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? `sin respuesta en ${TIMEOUT_MS / 1000} s`
      : `no se pudo conectar (${String(error?.cause?.code ?? error?.message ?? error).slice(0, 80)})`;
    return { status: 0, error: reason, ms: Date.now() - started };
  }
}

/**
 * One pass over a site: whether it is up and what each check saw.
 * @param {Site} site @param {FetchLike} [fetchImpl] @returns {Promise<Attempt>}
 */
export async function checkSite(site, fetchImpl = fetch) {
  const health = await timedFetch(`${site.url}/api/health`, fetchImpl);
  let json = null;
  try {
    json = JSON.parse(health.body ?? '');
  } catch {
    json = null;
  }
  const healthOk = health.status === 200 && json?.status === 'ok' && (json?.database === 'ok' || json?.database === undefined);
  const home = await timedFetch(`${site.url}/`, fetchImpl);
  const homeOk = home.status === 200 && /SkillPass/.test(home.body ?? '');
  /** @type {CheckResult[]} */
  const results = [
    {
      check: '/api/health', ok: healthOk, ms: health.ms,
      detail: health.status
        ? `HTTP ${health.status}${!json ? ' · respuesta no es JSON' : json.database ? ` · base de datos: ${json.database}` : ' · sin estado de la base de datos'}`
        : health.error ?? '',
    },
    { check: '/', ok: homeOk, ms: home.ms, detail: home.status ? `HTTP ${home.status}${home.status === 200 && !homeOk ? ' · sin la página esperada' : ''}` : home.error ?? '' },
  ];
  return { ok: results.every((r) => r.ok), results, release: typeof json?.release === 'string' ? json.release : null };
}

/**
 * Days until the site's TLS certificate expires, or null when it cannot be read.
 * @param {string} hostname @returns {Promise<number | null>}
 */
export function certificateDaysLeft(hostname) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: hostname, port: 443, servername: hostname, timeout: TIMEOUT_MS }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      const end = cert?.valid_to ? Date.parse(cert.valid_to) : NaN;
      resolve(Number.isFinite(end) ? Math.floor((end - Date.now()) / 86_400_000) : null);
    });
    socket.on('error', () => resolve(null));
    socket.on('timeout', () => {
      socket.destroy();
      resolve(null);
    });
  });
}

/** @param {CheckResult[]} results */
const table = (results) => [
  '| Comprobación | Resultado | Tiempo |',
  '|---|---|---|',
  ...results.map((r) => `| \`${r.check}\` | ${r.ok ? '✅' : '❌'} ${r.detail} | ${seconds(r.ms)} |`),
].join('\n');

/**
 * The issue a problem opens (or refreshes): title, body and the key that finds it again.
 * @param {Site} site @param {Observed} attempt @param {{ now: Date, elapsedMs: number, docs: string, mention: string }} ctx @returns {Problem}
 */
export function downProblem(site, attempt, ctx) {
  const host = new URL(site.url).host;
  return {
    key: `down:${site.key}`,
    title: `Caída: ${site.name} (${host}) no responde`,
    body: [
      `**${site.name}** (${site.url}) no pasó la revisión del ${when(ctx.now)} (hora de Ciudad de México): falló ${attempt.tries} veces seguidas en ${duration(ctx.elapsedMs)}.`,
      '',
      table(attempt.results),
      '',
      'Esta revisión es el respaldo del monitor externo de caídas: corre varias veces al día y cierra este aviso sola cuando el sitio vuelve a responder.',
      '',
      '**Qué revisar**',
      '- [Estado de Vercel](https://www.vercel-status.com) y el último despliegue del proyecto en Vercel.',
      '- [Estado de Supabase](https://status.supabase.com) y si el proyecto está pausado (el plan gratuito lo pausa tras 7 días sin uso).',
      '- Si sólo falla el dominio propio: el registro DNS (HostGator) y el dominio en Vercel → Settings → Domains.',
      `- Guía: ${ctx.docs}`,
      ...(ctx.mention ? ['', `cc ${ctx.mention}`] : []),
      marker(`down:${site.key}`),
    ].join('\n'),
  };
}

/** @param {Site} site @param {number} days @param {{ now: Date, docs: string, mention: string }} ctx @returns {Problem} */
export function certificateProblem(site, days, ctx) {
  const host = new URL(site.url).host;
  return {
    key: `cert:${site.key}`,
    title: `El certificado de ${host} vence en ${days} días`,
    body: [
      `El certificado TLS de **${host}** vence en **${days} días** (revisado el ${when(ctx.now)}).`,
      '',
      'Vercel lo renueva solo unos 30 días antes. Si no lo hizo, revisa en Vercel → Settings → Domains que el dominio siga verificado y que su registro DNS (HostGator) apunte a Vercel.',
      `Guía: ${ctx.docs}`,
      ...(ctx.mention ? ['', `cc ${ctx.mention}`] : []),
      marker(`cert:${site.key}`),
    ].join('\n'),
  };
}

/**
 * What to do with GitHub: open an issue for each new problem, refresh the ones still open, close the ones that went
 * away. Issues labeled by hand without a key are left alone.
 * @param {OpenIssue[]} openIssues @param {Problem[]} problems @param {{ now: Date, sites: Site[], observed: Observed[] }} ctx @returns {Action[]}
 */
export function plan(openIssues, problems, ctx) {
  /** @type {Action[]} */
  const actions = [];
  const byKey = new Map();
  for (const issue of openIssues) {
    const key = MARKER.exec(issue.body ?? '')?.[1];
    if (key && !byKey.has(key)) byKey.set(key, issue);
  }
  for (const problem of problems) {
    const issue = byKey.get(problem.key);
    actions.push(issue ? { type: 'update', number: issue.number, title: problem.title, body: problem.body } : { type: 'open', title: problem.title, body: problem.body });
  }
  const current = new Set(problems.map((p) => p.key));
  for (const [key, issue] of byKey) {
    if (current.has(key)) continue;
    const lasted = duration(ctx.now.getTime() - Date.parse(issue.created_at));
    const site = ctx.sites.find((s) => key.endsWith(`:${s.key}`));
    const ok = ctx.observed.find((o) => o.site.key === site?.key);
    const comment = key.startsWith('cert:')
      ? `✅ El certificado ya se renovó (revisado el ${when(ctx.now)}). Cierro este aviso.`
      : [`✅ **${site?.name ?? key}** volvió a responder (revisado el ${when(ctx.now)}; el aviso duró ${lasted}). Cierro este aviso.`,
        ...(ok ? ['', table(ok.results)] : [])].join('\n');
    actions.push({ type: 'close', number: issue.number, comment });
  }
  return actions;
}

/**
 * Minimal GitHub REST client for the repository's issues.
 * @param {{ token: string, repository: string, fetchImpl?: FetchLike, api?: string }} options @returns {IssueClient}
 */
export function githubClient({ token, repository, fetchImpl = fetch, api = 'https://api.github.com' }) {
  /** @param {string} method @param {string} path @param {unknown} [body] @param {{ allow?: number[] }} [options] */
  const call = async (method, path, body, { allow = [] } = {}) => {
    const res = await fetchImpl(`${api}/repos/${repository}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28',
        'content-type': 'application/json', 'user-agent': 'skillpass-uptime',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok && !allow.includes(res.status)) throw new Error(`GitHub ${method} ${path.split('?')[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : res.json().catch(() => null);
  };
  let labelReady = false;
  return {
    async listOpen() {
      const issues = await call('GET', `/issues?state=open&labels=${LABEL}&per_page=100`);
      return (issues ?? []).filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, body: i.body ?? '', created_at: i.created_at }));
    },
    async apply(action) {
      if (action.type === 'open') {
        if (!labelReady) {
          await call('POST', '/labels', { name: LABEL, color: 'b60205', description: 'Aviso automático de la revisión de caídas (scripts/uptime.mjs)' }, { allow: [422] });
          labelReady = true;
        }
        await call('POST', '/issues', { title: action.title, body: action.body, labels: [LABEL] });
      } else if (action.type === 'update') {
        await call('PATCH', `/issues/${action.number}`, { title: action.title, body: action.body });
      } else if (action.type === 'close') {
        await call('POST', `/issues/${action.number}/comments`, { body: action.comment });
        await call('PATCH', `/issues/${action.number}`, { state: 'closed', state_reason: 'completed' });
      }
    },
  };
}

/**
 * Logins to mention in new issues: UPTIME_NOTIFY (comma-separated) or the repository's owner.
 * @param {string | undefined} value @param {string | undefined} owner
 */
export function mentions(value, owner) {
  const logins = String(value || owner || '').split(',').map((s) => s.trim().replace(/^@/, '')).filter((s) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(s));
  return [...new Set(logins)].map((s) => `@${s}`).join(' ');
}

/**
 * @param {{ sites?: Site[], fetchImpl?: FetchLike, sleep?: (ms: number) => Promise<unknown>, github?: IssueClient | null, now?: () => Date,
 *   certificate?: (hostname: string) => Promise<number | null>, docs?: string, mention?: string, log?: (line: string) => void }} [options]
 * @returns {Promise<{ observed: Observed[], problems: Problem[], actions: Action[] }>}
 */
export async function run({
  sites = SITES, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), github = null,
  now = () => new Date(), certificate = certificateDaysLeft, docs = 'docs/DEPLOYMENT.md §10', mention = '', log = console.log,
} = {}) {
  /** @type {Observed[]} */
  const observed = [];
  /** @type {Problem[]} */
  const problems = [];
  for (const site of sites) {
    const started = Date.now();
    let attempt = await checkSite(site, fetchImpl);
    let tries = 1;
    for (const delay of RETRY_DELAYS_MS) {
      if (attempt.ok) break;
      await sleep(delay);
      attempt = await checkSite(site, fetchImpl);
      tries += 1;
    }
    /** @type {Observed} */
    const entry = { site, ...attempt, tries };
    observed.push(entry);
    const ctx = { now: now(), elapsedMs: Date.now() - started, docs, mention };
    log(`${attempt.ok ? 'OK  ' : 'DOWN'} ${site.name} ${site.url}${attempt.release ? ` (versión ${attempt.release})` : ''}: ${attempt.results.map((r) => `${r.check} ${r.detail} ${seconds(r.ms)}`).join(' · ')}${tries > 1 ? ` · ${tries} intentos` : ''}`);
    if (!attempt.ok) problems.push(downProblem(site, entry, ctx));
    if (attempt.ok && site.certificate) {
      const days = await certificate(new URL(site.url).hostname);
      entry.certificateDays = days;
      if (days !== null) log(`     certificado de ${new URL(site.url).hostname}: ${days} días`);
      if (days !== null && days < CERT_WARN_DAYS) problems.push(certificateProblem(site, days, ctx));
    }
  }
  const open = github ? await github.listOpen() : [];
  const actions = plan(open, problems, { now: now(), sites, observed });
  for (const action of actions) {
    log(`${github ? '' : '[dry-run] '}${action.type === 'open' ? `abrir: ${action.title}` : action.type === 'update' ? `actualizar #${action.number}` : `cerrar #${action.number}`}`);
    if (github) await github.apply(action);
  }
  return { observed, problems, actions };
}

/** @param {{ observed: Observed[], actions: Action[] }} result */
function summary(result) {
  const lines = ['## Revisión de caídas', '', '| Sitio | Estado | /api/health | / | Versión |', '|---|---|---|---|---|'];
  for (const o of result.observed) {
    const [health, home] = o.results;
    lines.push(`| ${o.site.name} | ${o.ok ? '✅ responde' : '❌ caído'} | ${health.detail} (${seconds(health.ms)}) | ${home.detail} (${seconds(home.ms)}) | ${o.release ?? '—'} |`);
  }
  if (result.actions.length) lines.push('', ...result.actions.map((a) => `- ${a.type === 'open' ? `Abrí: ${a.title}` : a.type === 'update' ? `Actualicé #${a.number}` : `Cerré #${a.number}`}`));
  return `${lines.join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dryRun = process.argv.includes('--dry-run');
  const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_REPOSITORY_OWNER, GITHUB_REF_NAME, GITHUB_SERVER_URL, UPTIME_NOTIFY, UPTIME_SITES, GITHUB_STEP_SUMMARY } = process.env;
  const sites = UPTIME_SITES ? JSON.parse(UPTIME_SITES) : SITES;
  const github = !dryRun && GITHUB_TOKEN && GITHUB_REPOSITORY ? githubClient({ token: GITHUB_TOKEN, repository: GITHUB_REPOSITORY }) : null;
  const docs = GITHUB_REPOSITORY
    ? `${GITHUB_SERVER_URL || 'https://github.com'}/${GITHUB_REPOSITORY}/blob/${GITHUB_REF_NAME || 'HEAD'}/nexus-skillpass-mvp-final/docs/DEPLOYMENT.md#10-monitoreo-caídas-y-errores`
    : 'docs/DEPLOYMENT.md §10';
  run({ sites, github, docs, mention: mentions(UPTIME_NOTIFY, GITHUB_REPOSITORY_OWNER) })
    .then((result) => {
      if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, summary(result));
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
