/**
 * Content-Security-Policy of every HTML page. `proxy.ts` makes a fresh nonce per request and
 * Next.js puts it on its own scripts (it reads the nonce from the request's CSP header), so no
 * inline script without that nonce can run: injected markup cannot execute JavaScript.
 */
/** Where Cloudflare Turnstile (the CAPTCHA) serves its script and its iframe. */
export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

export function contentSecurityPolicy({ nonce, dev = false, supabaseOrigin = '', captcha = false }: {
  nonce: string; dev?: boolean; supabaseOrigin?: string;
  /** Cloudflare Turnstile is on (TURNSTILE_SITE_KEY): its script and its iframe come from challenges.cloudflare.com. */
  captcha?: boolean;
}) {
  const supabase = supabaseOrigin ? ` ${supabaseOrigin}` : '';
  // Browsers that understand 'strict-dynamic' ignore the host and trust the script because the app's own adds it;
  // older ones fall back to the host.
  const turnstile = captcha ? ` ${TURNSTILE_ORIGIN}` : '';
  return [
    "default-src 'self'",
    // 'strict-dynamic' also trusts the chunks those scripts load; React needs eval only in development.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${turnstile}${dev ? " 'unsafe-eval'" : ''}`,
    // Style attributes (React `style` props) cannot carry a nonce, so inline styles stay allowed.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${supabase}`,
    "font-src 'self'",
    `connect-src 'self'${supabase}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(captcha ? [`frame-src ${TURNSTILE_ORIGIN}`] : []),
  ].join('; ');
}

/** 128 random bits, base64: unguessable and unique per response. */
export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
