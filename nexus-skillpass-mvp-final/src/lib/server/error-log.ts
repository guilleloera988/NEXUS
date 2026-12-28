import 'server-only';
import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { browserOf, fingerprintInput, LIMITS, nextRoute, routePattern, safePath, scrubStack, scrubText, type ErrorEntry, type ErrorSource } from '@/lib/error-scrub';
import { DEMO_COOKIE, verifyDemoSession } from './demo-session';
import { demoMode, supabaseConfig } from './env';
import { AppError } from './errors';
import { anonymousClient, rateLimitGate, rateLimitSecret } from './rate-limit';

/*
 * Error log (migration 20261205000002, docs/DEPLOYMENT.md §10). Unexpected failures go to the database, grouped and
 * without personal data: with Supabase through sp_report_app_error and the server gate (RATE_LIMIT_SECRET); in the
 * local DEMO into the visitor's own scenario. Reporting never throws and never holds a response for long: at most one
 * report per group every 10 s per instance (the occurrences in between ride on the next one), a 2 s timeout, and a
 * minute's pause after a failure.
 */

export interface ErrorContext {
  source: ErrorSource;
  /** URL pattern ('/verify/[code]') or, for a database call, the RPC's name. */
  route?: string;
  /** The request path (the query is dropped). */
  path?: string;
  digest?: string;
  userAgent?: string | null;
  /** Local DEMO scenario the error happened in (it is recorded there). */
  demoId?: string | null;
}

export type LoggedError = ErrorEntry & { fingerprint: string };

const release = () => (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 12);

// Domain answers and Next.js control flow are not failures.
const EXPECTED_MESSAGES = new Set(['unexpected', 'demo_expired', 'auth_required', 'profile_required', 'onboarding_required', 'forbidden',
  'admin_only', 'not_found', 'rate_limited', 'mfa_required']);

export function isExpectedError(error: unknown): boolean {
  // 'unexpected' is what the backend turns a database failure into, after reporting the original (source 'rpc').
  if (error instanceof AppError) return error.status < 500 || error.key === 'unexpected';
  const e = (error ?? {}) as { message?: unknown; digest?: unknown };
  if (typeof e.digest === 'string' && /^(?:NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(e.digest)) return true;
  return typeof e.message === 'string' && EXPECTED_MESSAGES.has(e.message);
}

/** What the log keeps about one occurrence. */
export function errorEntry(error: unknown, ctx: ErrorContext): LoggedError {
  const e = (error ?? {}) as { name?: unknown; message?: unknown; stack?: unknown; digest?: unknown; code?: unknown };
  const isError = error instanceof Error;
  const rawName = isError ? error.name : typeof e.name === 'string' ? e.name : '';
  let rawMessage: unknown = isError ? error.message : e.message;
  if (typeof rawMessage !== 'string') {
    try {
      rawMessage = typeof error === 'string' ? error : JSON.stringify(error) ?? String(error);
    } catch {
      rawMessage = String(error);
    }
  }
  const code = typeof e.code === 'string' && /^[\w-]{1,12}$/.test(e.code) ? `[${e.code}] ` : '';
  const entry: ErrorEntry = {
    source: ctx.source,
    route: (ctx.route ?? '').slice(0, LIMITS.route),
    // Shown in the admins' notices and e-mails: only an identifier (TypeError, PostgrestError), never free text.
    name: /^[A-Za-z_$][\w$.]{0,59}$/.test(rawName) ? rawName : 'Error',
    message: scrubText(`${code}${String(rawMessage).slice(0, 4000)}`, LIMITS.message),
    stack: scrubStack(isError ? error.stack : e.stack),
    digest: scrubText(ctx.digest ?? (typeof e.digest === 'string' ? e.digest : ''), LIMITS.digest),
    path: ctx.path ? safePath(ctx.path) : '',
    release: release(),
    browser: browserOf(ctx.userAgent),
  };
  return { ...entry, fingerprint: createHash('sha256').update(fingerprintInput(entry)).digest('hex') };
}

const THROTTLE_MS = 10_000;
const recent = new Map<string, { at: number; unsent: number }>();
let pausedUntil = 0;
let warned = false;

async function send(entry: LoggedError, count: number, demoId: string | null) {
  if (demoMode() === 'local' && demoId) {
    const { demoRecordAppError } = await import('./demo-db');
    await demoRecordAppError(demoId, { ...entry, count });
    return;
  }
  const secret = rateLimitSecret();
  const config = supabaseConfig();
  if (!secret || !config) return;
  const { error } = await anonymousClient(config.url, config.key)
    .rpc('sp_report_app_error', { p: { gate: rateLimitGate(secret), ...entry, count } })
    .abortSignal(AbortSignal.timeout(2000));
  if (error) throw new Error(error.message);
}

/** Records one occurrence; resolves when done. Never throws. */
export async function recordError(error: unknown, ctx: ErrorContext): Promise<void> {
  try {
    if (isExpectedError(error)) return;
    const entry = errorEntry(error, ctx);
    const now = Date.now();
    const seen = recent.get(entry.fingerprint);
    if (seen && now - seen.at < THROTTLE_MS) {
      seen.unsent += 1;
      return;
    }
    if (recent.size >= 500) for (const [key, value] of recent) if (now - value.at >= THROTTLE_MS) recent.delete(key);
    recent.set(entry.fingerprint, { at: now, unsent: 0 });
    if (now < pausedUntil) return;
    await send(entry, Math.min(1 + (seen?.unsent ?? 0), 10_000), ctx.demoId ?? null);
  } catch (failure) {
    pausedUntil = Date.now() + 60_000;
    if (!warned) {
      warned = true;
      console.error('[skillpass] error log unavailable:', failure instanceof Error ? failure.message.slice(0, 160) : 'error');
    }
  }
}

/** Records after the response when called inside a request (pages, actions, route handlers); right away otherwise. */
export function reportError(error: unknown, ctx: ErrorContext): void {
  try {
    after(() => recordError(error, ctx));
  } catch {
    void recordError(error, ctx);
  }
}

async function demoIdFrom(cookieHeader: string | null | undefined): Promise<string | null> {
  if (demoMode() !== 'local') return null;
  const cookie = (cookieHeader ?? '').split(/;\s*/).find((c) => c.startsWith(`${DEMO_COOKIE}=`));
  return (await verifyDemoSession(cookie ? decodeURIComponent(cookie.slice(DEMO_COOKIE.length + 1)) : null))?.id ?? null;
}

/** Path (for a server action, the page it was sent from), browser and local DEMO scenario of the current request. */
export async function currentRequestContext(): Promise<Pick<ErrorContext, 'route' | 'path' | 'userAgent' | 'demoId'>> {
  try {
    const h = await headers();
    let path = '';
    try {
      const referer = h.get('referer');
      path = referer ? new URL(referer).pathname : '';
    } catch {
      path = '';
    }
    return { route: path ? routePattern(path) : '', path, userAgent: h.get('user-agent'), demoId: await demoIdFrom(h.get('cookie')) };
  } catch {
    return {};
  }
}

/** Route handlers: the status for a caught error, recording failures nobody reported yet (the backend reports its own). */
export function failureStatus(error: unknown, route: string): number {
  if (error instanceof AppError) return error.status;
  reportError(error, { source: 'route', route });
  return 500;
}

type RequestInfo = { path: string; method: string; headers: Record<string, string | string[] | undefined> };
type RequestContext = { routePath?: string; routeType?: string };

/** instrumentation.ts onRequestError: what Next.js caught while rendering, in a route handler, action or the proxy. */
export async function recordRequestError(error: unknown, request: RequestInfo, context: RequestContext): Promise<void> {
  try {
    const header = (name: string) => {
      const value = request.headers?.[name];
      return Array.isArray(value) ? value[0] : value;
    };
    const source: ErrorSource = context.routeType === 'route' ? 'route' : context.routeType === 'action' ? 'action'
      : context.routeType === 'proxy' ? 'proxy' : 'render';
    const demoId = await demoIdFrom(header('cookie'));
    await recordError(error, {
      source, route: nextRoute(context.routePath) || routePattern(request.path), path: request.path, userAgent: header('user-agent'), demoId,
    });
  } catch {
    /* never let reporting fail a request */
  }
}
