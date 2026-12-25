import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, newNonce } from '@/lib/csp';
import { DEMO_COOKIE, verifyDemoSession } from '@/lib/server/demo-session';
import { captchaSiteKey, demoMode, supabaseConfig } from '@/lib/server/env';

const PRIVATE = /^\/(dashboard|challenges|workspace|validations|profile|my-skillpass|talent|interviews|organization|notifications|admin|onboarding|mfa|legal\/accept|pilot)(\/|$)/;

function supabaseOrigin() {
  try {
    const config = supabaseConfig();
    return config ? new URL(config.url).origin : '';
  } catch {
    return '';
  }
}

/**
 * Refreshes the Supabase session cookie on every navigation and sends signed-out visitors
 * of private routes to /login. This is a convenience layer: authorization is enforced again
 * by the server (session lookup) and, above all, by RLS and RPC checks in PostgreSQL.
 * Pages also get their Content-Security-Policy here, with a fresh script nonce (src/lib/csp.ts).
 */
export async function proxy(request: NextRequest) {
  // API routes answer data or files (file responses carry their own sandbox policy), not pages.
  const csp = request.nextUrl.pathname.startsWith('/api/') ? null : contentSecurityPolicy({
    nonce: newNonce(),
    dev: process.env.NODE_ENV === 'development',
    supabaseOrigin: supabaseOrigin(),
    captcha: Boolean(captchaSiteKey()),
  });
  // Next.js reads the nonce from the request's CSP header while rendering; re-run after cookie
  // updates so the page also sees the refreshed session.
  const forward = () => {
    const headers = new Headers(request.headers);
    if (csp) headers.set('content-security-policy', csp);
    return NextResponse.next({ request: { headers } });
  };
  let response = forward();
  const isPrivate = PRIVATE.test(request.nextUrl.pathname);
  let authenticated = false;

  if (demoMode() === 'local' && (await verifyDemoSession(request.cookies.get(DEMO_COOKIE)?.value))) authenticated = true;

  const config = supabaseConfig();
  if (config && !authenticated) {
    const supabase = createServerClient(config.url, config.key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (updates) => {
          for (const { name, value } of updates) request.cookies.set(name, value);
          response = forward();
          for (const { name, value, options } of updates) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    authenticated = Boolean(data.user);
  }

  if (isPrivate) {
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!authenticated) {
      // Next relativizes same-origin proxy redirects, so the visitor stays on the host they used.
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?${new URLSearchParams({ next: request.nextUrl.pathname + request.nextUrl.search })}`;
      const redirect = NextResponse.redirect(url);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }
  if (csp) response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|brand/|favicon.ico|icon.png|apple-icon.png|robots.txt|sitemap.xml|api/health|api/cron/|\\.well-known/|credentials/status/|og/).*)'],
};
