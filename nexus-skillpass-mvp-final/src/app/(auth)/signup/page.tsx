import type { Metadata } from 'next';
import { isJoinToken } from '@/lib/join-link';
import { legalEntity } from '@/lib/legal/config';
import { publicRead } from '@/lib/server/backend';
import { captchaSiteKey, supabaseConfig } from '@/lib/server/env';
import { getMessages } from '@/lib/i18n/server';
import { isUuid } from '@/lib/server/demo-session';
import type { PublicChallenge, PublicJoinLink } from '@/lib/types';
import { SignupForm } from '../auth-forms';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.signUp };
}

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const params = await searchParams;
  const type = params.type === 'company' || params.type === 'university' ? params.type : 'student';
  // A university sign-up link (/join/<token>) sends new students here: they sign up as students of that university.
  const token = isJoinToken(params.join) ? params.join : null;
  const info = token ? await publicRead<PublicJoinLink>('sp_public_join_link', { token }).catch(() => null) : null;
  const join = token && info ? { token, university: info.university.name } : null;
  // A shared challenge (/retos/<id>) sends them here too, to apply when they finish.
  const id = !join && isUuid(params.challenge) ? params.challenge : null;
  const wanted = id ? await publicRead<PublicChallenge>('sp_public_challenge', { id }).catch(() => null) : null;
  const challenge = wanted && !wanted.closed ? { id: wanted.id, title: wanted.title, company: wanted.organization.name } : null;
  return <SignupForm configured={Boolean(supabaseConfig())} captchaSiteKey={captchaSiteKey()} initialType={join || challenge ? 'student' : type} legal={Boolean(legalEntity())} join={join} challenge={challenge} />;
}
