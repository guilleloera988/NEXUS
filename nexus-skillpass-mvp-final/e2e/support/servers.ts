/** Where the servers that playwright.config.ts starts listen, for the config and the specs that reach them. */
export const E2E_PORT = Number(process.env.E2E_PORT || 3000);

/** Cloudflare's always-passing test site key; the CAPTCHA server below shows Turnstile with it. */
export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';

/**
 * The CAPTCHA server (e2e/captcha.spec.ts): the same build with TURNSTILE_SITE_KEY set and Supabase pointed at
 * e2e/support/fake-supabase-auth.mjs. It runs from the production build, so only CI runs (`CI=1`, after
 * `npm run build`) start it; never against a deployed E2E_BASE_URL.
 */
export const CAPTCHA_SERVER = process.env.CI && !process.env.E2E_BASE_URL
  ? { appPort: E2E_PORT + 1, authPort: E2E_PORT + 2, app: `http://127.0.0.1:${E2E_PORT + 1}`, auth: `http://127.0.0.1:${E2E_PORT + 2}` }
  : null;
