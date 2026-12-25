import { NextResponse } from 'next/server';
import { emailConfig } from '@/lib/server/email';
import { credentialIssuer } from '@/lib/server/open-badges';
import { siteOrigin } from '@/lib/server/urls';
import { captchaSiteKey, demoMode, supabaseConfig } from '@/lib/server/env';
import { anonymousClient } from '@/lib/server/rate-limit';
import { scannerStatus } from '@/lib/server/scanner';

type Database = { database: 'ok' | 'error' | 'off'; database_ms?: number };

// The database answer is reused for 10 s per instance, so frequent checks cannot turn into load.
let cached: { at: number; value: Database } | null = null;

async function database(): Promise<Database> {
  const config = supabaseConfig();
  if (!config) return { database: 'off' };
  if (cached && Date.now() - cached.at < 10_000) return cached.value;
  const started = Date.now();
  let ok = false;
  try {
    const { data, error } = await anonymousClient(config.url, config.key).rpc('sp_health', { p: {} }).abortSignal(AbortSignal.timeout(4000));
    // A database without migration 20261205000002 answers "function not found": it is up all the same.
    ok = error ? error.code === 'PGRST202' : (data as { ok?: unknown } | null)?.ok === true;
  } catch {
    ok = false;
  }
  const value: Database = { database: ok ? 'ok' : 'error', database_ms: Date.now() - started };
  cached = { at: Date.now(), value };
  return value;
}

/**
 * Deployment check (docs/DEPLOYMENT.md §10): whether the app and its database answer, plus which features are
 * configured. Never values or secrets. 503 when the database does not answer, so plain uptime monitors notice.
 */
export async function GET() {
  const db = await database();
  return NextResponse.json(
    {
      status: db.database === 'error' ? 'degraded' : 'ok', ...db, supabase: Boolean(supabaseConfig()), demoMode: demoMode(),
      antivirus: await scannerStatus(), captcha: captchaSiteKey() ? 'on' : 'off', email: emailConfig() ? 'on' : 'off', openBadges: credentialIssuer(await siteOrigin()) ? 'on' : 'off',
      release: (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || null, time: new Date().toISOString(),
    },
    { status: db.database === 'error' ? 503 : 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
