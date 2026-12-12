/*
 * What the error log (migration 20261205000002) may keep about a failure: no e-mail addresses, tokens, query
 * strings, row values or people's slugs, and bounded lengths. Also the normalized pieces that group the same
 * failure across visitors (ids, numbers and quoted values removed). Shared by the server reporter and the
 * browser listener, so it imports nothing.
 */

export const ERROR_SOURCES = ['render', 'route', 'action', 'proxy', 'rpc', 'client'] as const;
export type ErrorSource = (typeof ERROR_SOURCES)[number];

export const LIMITS = { route: 200, name: 120, message: 600, stack: 4000, digest: 64, path: 300, release: 40, browser: 80 } as const;

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const CODE = /\b(?:SKP|CST)-\d{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const HAS_EMAIL = new RegExp(EMAIL.source, 'i');
const JWT = /\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}/g;
const AUTH_HEADER = /\b(Bearer|Basic|Token)\s+[\w.~+/=-]{8,}/gi;
const SECRET_PARAM = /\b((?:access_|refresh_)?token(?:_hash)?|code|key|apikey|api_key|secret|password|signature|sig|otp)=[^\s&#"'<>]+/gi;
// A URL or a path followed by a query string: the query goes (it may carry codes, tokens or search terms).
// No lookbehind: older Safari cannot parse it, and this module may reach the browser.
const QUERY = /(\bhttps?:\/\/[^\s?#"'<>]+|(?:^|[\s("'=])\/[^\s?#"'<>]*)\?[^\s#"'<>)]*/g;
// PostgreSQL row values in constraint messages ("Failing row contains (...)", "Key (email)=(...)").
const ROW_VALUES = /\bFailing row contains \([^)]*\)/g;
const KEY_VALUES = /\bKey \(([^)]{0,200})\)=\([^)]*\)/g;
// Opaque credentials: long strings mixing upper and lower case with digits (API keys, signatures), and long hex.
// Readable names (constraints, functions, file paths) never mix all three, so they survive.
const LONG_TOKEN = /\b(?=[\w+-]*[A-Z])(?=[\w+-]*[a-z])(?=[\w+-]*\d)[\w+-]{24,}={0,2}/g;
const LONG_HEX = /\b[0-9a-f]{48,}\b/gi;

const oneLine = (value: string) => value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ');

/** Removes personal data and secrets from free text, then cuts it to `max` characters. */
export function scrubText(value: unknown, max: number): string {
  if (value === null || value === undefined) return '';
  const text = oneLine(String(value))
    .replace(JWT, '<token>')
    .replace(AUTH_HEADER, '$1 <token>')
    .replace(QUERY, '$1?<query>')
    .replace(SECRET_PARAM, (_m, name: string) => `${name}=<redacted>`)
    .replace(EMAIL, '<email>')
    .replace(ROW_VALUES, 'Failing row contains (<row>)')
    .replace(KEY_VALUES, 'Key ($1)=(<value>)')
    .replace(LONG_TOKEN, '<token>')
    .replace(LONG_HEX, '<hex>')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A request path without query or fragment, people's slugs or sign-up codes. */
export function safePath(value: unknown): string {
  let raw = typeof value === 'string' ? value : '';
  try {
    if (/^https?:\/\//i.test(raw)) raw = new URL(raw).pathname;
  } catch {
    raw = '';
  }
  const path = raw.split(/[?#]/, 1)[0] || '/';
  const segments = path.split('/').map((segment, i, all) => {
    if (!segment) return segment;
    let s: string;
    try {
      s = decodeURIComponent(segment);
    } catch {
      s = segment;
    }
    const previous = all[i - 1];
    if (previous === 'skillpass' && i === 2) return '[slug]';
    if (previous === 'join' && i === 2) return '[code]';
    if (HAS_EMAIL.test(s)) return '[email]';
    if (/^[A-Za-z0-9_-]{20,}$/.test(s) && !/^[0-9a-f-]{36}$/i.test(s)) return '[token]';
    return s.replace(/[^\w\-.[\]~@]/g, '_');
  });
  const out = segments.join('/');
  return out.length > LIMITS.path ? out.slice(0, LIMITS.path) : out;
}

/** The page or endpoint an error belongs to, with ids and codes generalized: '/workspace/[id]', '/verify/[code]'. */
export function routePattern(value: unknown): string {
  const route = safePath(value)
    .split('/')
    .map((s) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? '[id]'
      : /^(?:SKP|CST)-\d{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(s) ? '[code]'
        : /^\d+$/.test(s) ? '[n]' : s))
    .join('/');
  return route.slice(0, LIMITS.route);
}

/** Next.js route file paths ('/app/(app)/verify/[code]/page') as the URL pattern they serve ('/verify/[code]'). */
export function nextRoute(routePath: unknown): string {
  if (typeof routePath !== 'string' || !routePath) return '';
  const route = routePath
    .replace(/^\/?(?:src\/)?app(?=\/|$)/, '')
    .replace(/\/\([^/)]+\)/g, '')
    .replace(/\/(?:page|route|layout|default|error|loading|not-found)$/, '')
    || '/';
  return route.slice(0, LIMITS.route);
}

/** The message as it groups: no ids, codes, numbers, quoted values or long hex. */
export function normalizeMessage(message: string): string {
  return message
    .replace(UUID, '<id>')
    .replace(CODE, '<code>')
    .replace(/"[^"]{0,200}"|'[^']{0,200}'|«[^»]{0,200}»|`[^`]{0,200}`/g, '<str>')
    .replace(/\b[0-9a-f]{8,}\b/gi, '<hex>')
    .replace(/\b\d+(?:[.,]\d+)?\b/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** The first lines of a stack trace, without origins, absolute paths, queries or personal data. */
export function scrubStack(stack: unknown, maxLines = 12): string {
  if (typeof stack !== 'string' || !stack) return '';
  const lines = stack.split('\n').slice(0, maxLines + 1).map((line) => oneLine(line)
    .replace(/\b(?:https?|webpack-internal|file):\/\/\/?[^/\s)]*/g, '')
    .replace(/(?:\/[\w.@-]+)*\/(\.next\/|node_modules\/|src\/)/g, '$1')
    .slice(0, 300));
  return scrubText(lines.join('\n'), LIMITS.stack);
}

/** "Chrome 131 · Android": browser family and major version plus the operating system, nothing finer. */
export function browserOf(userAgent: unknown): string {
  if (typeof userAgent !== 'string' || !userAgent) return '';
  const ua = userAgent;
  const pick = (re: RegExp, name: string) => {
    const m = re.exec(ua);
    return m ? `${name} ${m[1]}` : null;
  };
  const browser = pick(/\bEdg(?:e|A|iOS)?\/(\d+)/, 'Edge') ?? pick(/\bOPR\/(\d+)/, 'Opera') ?? pick(/\bSamsungBrowser\/(\d+)/, 'Samsung Internet')
    ?? pick(/\bFirefox\/(\d+)/, 'Firefox') ?? pick(/\bFxiOS\/(\d+)/, 'Firefox') ?? pick(/\bCriOS\/(\d+)/, 'Chrome')
    ?? pick(/\bChrome\/(\d+)/, 'Chrome') ?? pick(/\bVersion\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari\//, 'Safari') ?? 'Otro';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /CrOS/.test(ua) ? 'ChromeOS'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return [browser, os].filter(Boolean).join(' · ').slice(0, LIMITS.browser);
}

/** Browser noise that says nothing about SkillPass: extensions, aborted requests, lost connections, stale chunks. */
export function isBrowserNoise(message: string, stack: string, origin: string): boolean {
  if (/ResizeObserver loop|^Script error\.?$|Non-Error promise rejection captured|^(?:Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?)$|The network connection was lost|AbortError|The operation was aborted|signal is aborted|ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(message)) {
    return true;
  }
  // An error thrown by something other than our own bundles (a browser extension, an injected script).
  if (stack && !stack.includes('/_next/') && !(origin && stack.includes(origin))) return true;
  return /\b(?:chrome|moz|safari(?:-web)?)-extension:\/\//.test(stack);
}

export interface ErrorEntry {
  source: ErrorSource; route: string; name: string; message: string; stack: string; digest: string; path: string; release: string; browser: string;
}

/** The text the fingerprint is computed from: where, what and the normalized message. */
export const fingerprintInput = (entry: Pick<ErrorEntry, 'source' | 'route' | 'name' | 'message'>) =>
  [entry.source, entry.route, entry.name, normalizeMessage(entry.message)].join('\n');
