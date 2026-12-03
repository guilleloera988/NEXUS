/**
 * Content-Security-Policy of every HTML page. `proxy.ts` makes a fresh nonce per request and
 * Next.js puts it on its own scripts (it reads the nonce from the request's CSP header), so no
 * inline script without that nonce can run: injected markup cannot execute JavaScript.
 */
export function contentSecurityPolicy({ nonce, dev = false, supabaseOrigin = '' }: { nonce: string; dev?: boolean; supabaseOrigin?: string }) {
  const supabase = supabaseOrigin ? ` ${supabaseOrigin}` : '';
  return [
    "default-src 'self'",
    // 'strict-dynamic' also trusts the chunks those scripts load; React needs eval only in development.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // Style attributes (React `style` props) cannot carry a nonce, so inline styles stay allowed.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${supabase}`,
    "font-src 'self'",
    `connect-src 'self'${supabase}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

/** 128 random bits, base64: unguessable and unique per response. */
export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
