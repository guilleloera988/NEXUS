import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { BrandLink } from '@/components/ui/brand';
import { LocaleSwitch } from '@/components/shell/locale-switch';
import { getMessages } from '@/lib/i18n/server';
import { Alert } from '@/components/ui/primitives';
import { firstName } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMe, getSession, publicRead, read } from '@/lib/server/backend';
import { legalPending } from '@/lib/server/legal';
import { signupLink } from '@/lib/server/signup-link';
import { InvitationsPanel } from '@/components/invitations';
import type { InterviewTarget, Lookups, MyUniversity, PendingInvitation, PublicChallenge, SkillPassMe } from '@/lib/types';
import { OnboardingForm } from './onboarding-form';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.onboarding.title };
}

export default async function OnboardingPage() {
  const me = await getMe();
  if (!me) redirect('/login?next=/onboarding');
  if (me.profile.onboarding_completed) redirect('/dashboard');
  if (await legalPending()) redirect('/legal/accept?next=/onboarding');
  const { t, locale } = await getMessages();
  const lookups = await read<Lookups>('sp_lookups');
  // Databases without migration 20261103000001 have no membership verification.
  const membership = me.profile.role === 'student' ? await read<MyUniversity>('sp_my_university').catch(() => null) : null;
  const join = await signupLink(me, membership);
  // Whoever signed up from a shared challenge goes back to it when they finish (actions/profile.ts).
  const session = await getSession();
  const wanted = me.profile.role === 'student' && session?.mode === 'supabase' && session.challengeId
    ? await publicRead<PublicChallenge>('sp_public_challenge', { id: session.challengeId }).catch(() => null) : null;
  const interview = me.profile.role === 'company' && session?.mode === 'supabase' && session.credentialCode
    ? await publicRead<InterviewTarget>('sp_public_interview', { code: session.credentialCode }).catch(() => null) : null;
  // Databases without migration 20261203000002 attach invitations on their own and have no answer to give.
  const invitations = me.profile.role !== 'student' && me.profile.role !== 'admin'
    ? await read<PendingInvitation[]>('sp_my_invitations').catch(() => [])
    : [];
  const declared = me.profile.role === 'student'
    ? ((await read<SkillPassMe | null>('sp_skillpass_me'))?.declared_skills ?? []).map((c) => c.id)
    : [];
  const needsOrganization = me.memberships.length === 0;
  const form = <OnboardingForm profile={me.profile} lookups={lookups} declared={declared} needsOrganization={needsOrganization} membership={membership} join={join} />;
  return (
    <div className="min-h-dvh bg-ink-50">
      <header className="negra bg-ink-950">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <BrandLink tone="light" />
          <LocaleSwitch locale={locale} tone="dark" />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <h1 className="text-[2rem] font-extrabold leading-tight sm:text-4xl">{t.onboarding.title}</h1>
        <p className="mt-1.5 text-lg text-ink-600">{t.onboarding.subtitle}</p>
        {wanted && !wanted.closed && <Alert tone="gold" className="mt-6">{fmt(t.publicChallenge.onboardingNote, { title: wanted.title })}</Alert>}
        {interview?.open && <Alert tone="gold" className="mt-6">{fmt(t.interview.onboardingNote, { name: firstName(interview.name) })}</Alert>}
        <div className="mt-7">{invitations.length > 0 && <InvitationsPanel invitations={invitations} context="onboarding" />}</div>
        {invitations.length > 0 && needsOrganization ? (
          // Whoever was invited has one thing to answer; registering an organization of their own is the exception.
          <details className="group card card-pad">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">{me.profile.role === 'university' ? t.onboarding.university.ownInstead : t.onboarding.company.ownInstead} <ChevronDown className="size-5 shrink-0 transition group-open:rotate-180" aria-hidden /></summary>
            <div className="pt-4">{form}</div>
          </details>
        ) : <div className="card card-pad">{form}</div>}
      </main>
    </div>
  );
}
