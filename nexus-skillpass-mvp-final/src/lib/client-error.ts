import { isBrowserNoise } from '@/lib/error-scrub';

/*
 * Browser errors for the error log (docs/DEPLOYMENT.md §10): uncaught errors, unhandled promise rejections and what
 * an error page caught without a server digest (the server already recorded those). At most five per page load,
 * each message once; noise from extensions, lost connections or stale chunks is dropped. The server strips personal
 * data before storing anything.
 */
const sent = new Set<string>();

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'boundary';

export function sendClientError(error: unknown, kind: ClientErrorKind, filename = ''): void {
  try {
    if (typeof window === 'undefined' || sent.size >= 5) return;
    const e = (error ?? {}) as { name?: unknown; message?: unknown; stack?: unknown };
    const name = error instanceof Error ? error.name : typeof e.name === 'string' ? e.name : kind === 'unhandledrejection' ? 'UnhandledRejection' : 'Error';
    const message = (error instanceof Error ? error.message : typeof error === 'string' ? error : typeof e.message === 'string' ? e.message : String(error)).slice(0, 1000);
    const stack = (error instanceof Error && typeof error.stack === 'string' ? error.stack : typeof e.stack === 'string' ? e.stack : '').slice(0, 6000);
    if (isBrowserNoise(message, stack || filename, window.location.origin)) return;
    const key = `${name}\n${message}`;
    if (sent.has(key)) return;
    sent.add(key);
    void fetch('/api/client-errors', {
      method: 'POST',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, name: name.slice(0, 120), message, stack, path: window.location.pathname }),
    }).catch(() => undefined);
  } catch {
    /* reporting must never break the page */
  }
}
