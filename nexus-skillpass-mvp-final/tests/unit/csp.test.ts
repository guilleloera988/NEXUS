import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, newNonce } from '@/lib/csp';

const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('content security policy', () => {
  it('only runs scripts that carry the nonce, never arbitrary inline ones', () => {
    const csp = contentSecurityPolicy({ nonce: 'abc123', supabaseOrigin: 'https://x.supabase.co' });
    const script = directive(csp, 'script-src');
    expect(script).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' https://x.supabase.co");
    for (const rule of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(csp).toContain(rule);
  });

  it('lets Cloudflare Turnstile (the CAPTCHA) in only while it is on', () => {
    const off = contentSecurityPolicy({ nonce: 'n' });
    expect(off).not.toContain('challenges.cloudflare.com');
    expect(directive(off, 'frame-src')).toBe('');
    const on = contentSecurityPolicy({ nonce: 'n', captcha: true });
    expect(directive(on, 'script-src')).toBe("script-src 'self' 'nonce-n' 'strict-dynamic' https://challenges.cloudflare.com");
    expect(directive(on, 'frame-src')).toBe('frame-src https://challenges.cloudflare.com');
    expect(directive(on, 'connect-src')).toBe("connect-src 'self'");
    for (const rule of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "form-action 'self'"]) expect(on).toContain(rule);
  });

  it('allows eval only in development', () => {
    expect(directive(contentSecurityPolicy({ nonce: 'n', dev: true }), 'script-src')).toContain("'unsafe-eval'");
  });

  it('makes a fresh, unguessable nonce each time', () => {
    const nonces = new Set(Array.from({ length: 200 }, newNonce));
    expect(nonces.size).toBe(200);
    for (const n of nonces) expect(n).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
