import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { Me } from '@/lib/types';
import { getMe } from './backend';
import { legalPending } from './legal';
import { getMfaState, mfaPending } from './mfa';

/**
 * The signed-in account, once it may use the platform; otherwise a redirect to the step it still owes
 * (sign in, onboarding, the legal texts or the second factor).
 *
 * Every page under (app) calls this itself. The (app) layout runs the same checks, but a layout does not stop
 * the page under it from rendering, and on client navigation it does not run again. Without this, an admin who
 * still owes the second factor reached the dashboard, whose admin data the database withholds, and saw an error.
 */
export const requireMe = cache(async (): Promise<Me> => {
  const me = await getMe();
  if (!me) redirect('/login');
  if (!me.profile.onboarding_completed) redirect('/onboarding');
  // Accounts created before the legal texts (or before their current version) accept them first.
  if (await legalPending()) redirect('/legal/accept');
  // Admins and supervisors complete the second factor before anything else when the database requires it.
  if (mfaPending(await getMfaState(), me.profile.role)) redirect('/mfa');
  return me;
});
