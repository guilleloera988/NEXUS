import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { secretKeyMultibase } from './src/lib/credentials/multikey';
import { ACCOUNT_SERVER, CAPTCHA_SERVER, E2E_PORT as port, TURNSTILE_TEST_SITE_KEY } from './e2e/support/servers';

const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;
// Use a preinstalled Chromium when present (CI images, sandboxes); otherwise Playwright's own.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, actionTimeout: 30_000, navigationTimeout: 90_000, locale: 'es-MX', timezoneId: 'America/Mexico_City', trace: 'retain-on-failure', screenshot: 'only-on-failure', launchOptions },
  projects: [
    { name: 'desktop', testIgnore: /mobile\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', testMatch: /mobile\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : [{
    // CI runs against the production build (`npm run build` first); locally the dev server is reused.
    command: process.env.CI ? `npx next start --hostname 127.0.0.1 --port ${port}` : `npx next dev --webpack --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      NEXUS_DEMO_MODE: 'local', NEXT_PUBLIC_APP_URL: baseURL,
      // Fictional entity: makes the legal texts live for e2e/legal.spec.ts (DEMO personas are never asked to accept).
      LEGAL_ENTITY_NAME: 'AINDEV E2E, S.A. de C.V.', LEGAL_ENTITY_ADDRESS: 'Av. de Prueba 100, Aguascalientes, Ags., México',
      LEGAL_CONTACT_EMAIL: 'privacidad@aindev.invalid', LEGAL_JURISDICTION: 'Aguascalientes, Aguascalientes',
      // A throwaway signing key for this run: Open Badges 3.0 downloads (e2e/open-badges.spec.ts).
      CREDENTIAL_SIGNING_KEY: secretKeyMultibase(randomBytes(32)),
    },
  }, ...(CAPTCHA_SERVER ? [{
    // e2e/captcha.spec.ts: a stand-in for Supabase that records the CAPTCHA token of each Auth call…
    command: 'node e2e/support/fake-supabase-auth.mjs',
    url: `${CAPTCHA_SERVER.auth}/__ready`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { FAKE_SUPABASE_PORT: String(CAPTCHA_SERVER.authPort) },
  }, {
    // …and the same build with the CAPTCHA on, signing in against that stand-in.
    command: `npx next start --hostname 127.0.0.1 --port ${CAPTCHA_SERVER.appPort}`,
    url: `${CAPTCHA_SERVER.app}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      NEXUS_DEMO_MODE: 'off', NEXT_PUBLIC_APP_URL: CAPTCHA_SERVER.app, TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
      NEXT_PUBLIC_SUPABASE_URL: CAPTCHA_SERVER.auth, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-anon-key',
    },
  }] : []), ...(ACCOUNT_SERVER ? [{
    // e2e/first-days.spec.ts: an empty platform with the real migrations…
    command: 'node e2e/support/supabase-local.mjs',
    url: `${ACCOUNT_SERVER.supabase}/__ready`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { SUPABASE_LOCAL_PORT: String(ACCOUNT_SERVER.supabasePort) },
  }, {
    // …and the same build with real accounts on it.
    command: `npx next start --hostname 127.0.0.1 --port ${ACCOUNT_SERVER.appPort}`,
    url: `${ACCOUNT_SERVER.app}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      NEXUS_DEMO_MODE: 'off', NEXT_PUBLIC_APP_URL: ACCOUNT_SERVER.app, DEMO_URL: 'https://demo.example',
      NEXT_PUBLIC_SUPABASE_URL: ACCOUNT_SERVER.supabase, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-anon-key',
    },
  }] : [])],
});
