'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { DEMO_PERSONAS, DEMO_PERSONA_KEYS, type DemoPersona } from '@/lib/demo-personas';
import { fdString, runAction } from '@/lib/server/action';
import { createDemoScenario, demoScenarioExists } from '@/lib/server/demo-db';
import { DEMO_COOKIE, signDemoSession, verifyDemoSession } from '@/lib/server/demo-session';
import { demoMode, demoTtlHours } from '@/lib/server/env';
import { reportError } from '@/lib/server/error-log';
import { AppError, isAuthRateLimit } from '@/lib/server/errors';
import { LIMITS, clientNetwork, limitAttempts } from '@/lib/server/rate-limit';
import { supabaseServer } from '@/lib/server/supabase';
import { safeNextPath } from '@/lib/safety';

/**
 * Signs the visitor in as a fictional demo persona.
 * local    → isolated PGlite scenario per visitor (reused when switching persona).
 * supabase → password sign-in to the demo accounts of a dedicated Supabase demo project.
 */
export async function enterDemo(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return signInAs(fd, true);
}

async function signInAs(fd: FormData, arriving: boolean): Promise<ActionState> {
  const persona = fdString(fd, 'persona') as DemoPersona;
  const next = safeNextPath(fdString(fd, 'next') || '/dashboard');
  const fresh = fdString(fd, 'fresh') === '1';
  const result = await runAction(async () => {
    if (!DEMO_PERSONA_KEYS.includes(persona)) throw new AppError('invalid_field', 400, 'persona');
    const h = await headers();
    const mode = demoMode();
    await limitAttempts([{ rule: mode === 'local' ? LIMITS.demoLocal : LIMITS.demo, id: await clientNetwork() }]);
    const jar = await cookies();
    if (mode === 'local') {
      const current = await verifyDemoSession(jar.get(DEMO_COOKIE)?.value);
      const id = !fresh && current && (await demoScenarioExists(current.id)) ? current.id : await createDemoScenario();
      jar.set(DEMO_COOKIE, await signDemoSession(id, persona), {
        httpOnly: true, sameSite: 'lax', secure: h.get('x-forwarded-proto') === 'https', path: '/', maxAge: demoTtlHours() * 3600,
      });
      return;
    }
    if (mode === 'supabase') {
      const password = process.env.NEXUS_DEMO_PASSWORD;
      if (!password) throw new AppError('demo_disabled', 503);
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.signInWithPassword({ email: DEMO_PERSONAS[persona].email, password });
      if (error) throw isAuthRateLimit(error) ? new AppError('rate_limited', 429) : new AppError('demo_disabled', 503);
      // Everybody shares that scenario: whoever arrives finds it as new if somebody finished it or it is from another day
      // (supabase/demo/restart.sql). A project without that function keeps its scenario as it is.
      if (arriving) {
        const { error: refused } = await supabase.rpc('sp_demo_restart', { p: {} });
        if (refused && refused.code !== 'PGRST202') reportError(refused, { source: 'rpc', route: 'sp_demo_restart', demoId: null });
      }
      return;
    }
    throw new AppError('demo_disabled', 503);
  });
  if (result.ok) redirect(next);
  return result;
}

export async function exitDemo(): Promise<never> {
  (await cookies()).delete(DEMO_COOKIE);
  redirect('/demo');
}

/** Form-action variant used by the persona switcher and the guided demo. */
export async function switchPersona(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return signInAs(fd, false);
}
