import 'server-only';
import { cookies } from 'next/headers';
import { JOIN_COOKIE, isJoinToken } from '@/lib/join-link';
import type { Me, MyUniversity, PublicJoinLink, SignupLink } from '@/lib/types';
import { getSession, publicRead } from './backend';

/**
 * The university sign-up link a new student's account was created from, while it can still be used. It travels with the
 * account (sign-up data), because the confirmation e-mail is often opened on another device; the cookie covers older
 * sign-ups. Null for anyone who already has, or already asked for, a university.
 */
export async function signupLink(me: Me, membership: MyUniversity | null): Promise<SignupLink | null> {
  if (me.profile.role !== 'student' || !membership || membership.university || membership.request) return null;
  const session = await getSession();
  const token = (session?.mode === 'supabase' ? session.joinToken : undefined) ?? (await cookies()).get(JOIN_COOKIE)?.value;
  if (!isJoinToken(token)) return null;
  const link = await publicRead<PublicJoinLink>('sp_public_join_link', { token }, me.mode === 'demo' ? me.demoId : null).catch(() => null);
  return link && { token, university: link.university, autoApprove: link.auto_approve };
}
