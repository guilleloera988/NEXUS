import 'server-only';
import path from 'node:path';

export type DemoMode = 'local' | 'supabase' | 'off';

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

export function demoMode(): DemoMode {
  const raw = (process.env.NEXUS_DEMO_MODE || '').trim().toLowerCase();
  if (raw === 'local' || raw === 'supabase' || raw === 'off') {
    // The embedded database needs a persistent local disk; refuse it on Vercel functions.
    if (raw === 'local' && process.env.VERCEL) return 'off';
    return raw;
  }
  return process.env.VERCEL ? 'off' : 'local';
}

export const demoDataDir = () => path.resolve(process.env.NEXUS_DEMO_DATA_DIR || '.demo-data');
export const demoTtlHours = () => Math.min(Math.max(Number(process.env.NEXUS_DEMO_TTL_HOURS) || 48, 1), 24 * 30);
export const demoMaxSessions = () => Math.min(Math.max(Number(process.env.NEXUS_DEMO_MAX_SESSIONS) || 50, 1), 500);
/**
 * Where the public demo lives when this deployment has none (production keeps fictional data out of the real
 * database). DEMO_URL is an https origin, e.g. https://skillpass-demo.vercel.app; anything else is ignored.
 */
export function publicDemoUrl() {
  const raw = process.env.DEMO_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Where companies and universities talk to somebody at AINDEV (front page): SALES_CONTACT_URL, an https address such as a
 * WhatsApp link (https://wa.me/52…) or a calendar. Without it, or if it is anything else, the page offers the support mailbox.
 */
export function salesContact() {
  const raw = process.env.SALES_CONTACT_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Cloudflare Turnstile site key: a public value (the secret key lives only in Supabase Auth). While it is set, the
 * forms that reach Supabase Auth show the check and send its token; Supabase verifies the token once its own
 * CAPTCHA protection is on (docs/DEPLOYMENT.md §3.4). Read on each request, not baked into the build (on Vercel a
 * changed variable still takes a redeploy). Anything that is not a plausible key is ignored, never put in the page.
 */
export function captchaSiteKey() {
  const key = process.env.TURNSTILE_SITE_KEY?.trim();
  return key && /^[0-9A-Za-z_-]{10,100}$/.test(key) ? key : null;
}

export const maxUploadBytes = () => Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB) || 4, 1), 10) * 1024 * 1024;

/** Absolute origin for links that leave the app (QR codes, e-mails, share URLs). */
export function appOrigin(requestOrigin?: string | null) {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through */
    }
  }
  return requestOrigin || 'http://127.0.0.1:3000';
}
