import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FlaskConical, GraduationCap, LinkIcon } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { JoinUniversityForm } from '@/components/university-join-link';
import { Alert } from '@/components/ui/primitives';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { isJoinToken } from '@/lib/join-link';
import { getMe, publicRead, read } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { legalPending } from '@/lib/server/legal';
import type { MyUniversity, PublicJoinLink } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function load(token: string, demo: string | null) {
  if (!isJoinToken(token)) return null;
  // Databases without migration 20261203000001 have no links: the page says the link is not valid.
  return publicRead<PublicJoinLink>('sp_public_join_link', { token }, demo).catch(() => null);
}

const demoOf = (value: unknown) => (typeof value === 'string' && isUuid(value) ? value : null);

export async function generateMetadata({ params, searchParams }: PageProps<'/join/[token]'>): Promise<Metadata> {
  const { t } = await getMessages();
  const info = await load((await params).token, demoOf((await searchParams).demo));
  return {
    title: info ? fmt(t.joinLink.pageTitle, { university: info.university.name }) : t.joinLink.invalidTitle,
    robots: { index: false, follow: false },
  };
}

/** A university's sign-up link (migration 20261203000001): who the university is, and how to join it. */
export default async function JoinUniversityPage({ params, searchParams }: PageProps<'/join/[token]'>) {
  const token = (await params).token;
  const demo = demoOf((await searchParams).demo);
  const { t } = await getMessages();
  const J = t.joinLink;
  const info = await load(token, demo);
  const me = info ? await getMe().catch(() => null) : null;
  const here = `/join/${token}${demo ? `?demo=${demo}` : ''}`;
  if (me && (await legalPending())) redirect(`/legal/accept?next=${encodeURIComponent(here)}`);
  const membership = me?.profile.role === 'student' ? await read<MyUniversity>('sp_my_university').catch(() => null) : null;
  const university = info?.university.name ?? '';
  const how = !info ? '' : info.auto_approve ? fmt(J.pageAuto, { university })
    : info.domains.length > 0 ? fmt(J.pageDomains, { domains: info.domains.map((d) => `@${d}`).join(', ') }) : J.pageManual;

  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        {!info ? (
          <section className="card p-8 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-ink-100 text-ink-600"><LinkIcon className="size-7" aria-hidden /></span>
            <h1 className="mt-4 text-2xl font-extrabold">{J.invalidTitle}</h1>
            <p className="mx-auto mt-2 max-w-md text-ink-500">{J.invalidText}</p>
            <Link href="/signup?type=student" className="btn-primary mt-6">{J.signUp}</Link>
          </section>
        ) : (
          <section className="card p-6 sm:p-8">
            {info.university.is_demo && (
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold-300 bg-gold-50 px-3 py-1 text-xs font-semibold text-gold-800"><FlaskConical className="size-4" aria-hidden /> {t.demo.badge}</p>
            )}
            <span className="grid size-14 place-items-center rounded-2xl bg-ink-950 text-gold-300"><GraduationCap className="size-7" aria-hidden /></span>
            <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">{fmt(J.pageTitle, { university })}</h1>
            {info.university.campus && <p className="mt-1 text-sm text-ink-500">{info.university.campus}</p>}
            <p className="mt-4 leading-relaxed text-ink-700">{J.pageIntro}</p>
            <p className="mt-3 rounded-xl bg-gold-50 px-4 py-3 text-sm font-medium text-ink-800 ring-1 ring-gold-300">{how}</p>

            <div className="mt-6">
              {!me ? (
                <div className="flex flex-wrap gap-3">
                  <Link href={`/signup?type=student&join=${token}`} className="btn-primary">{J.signUp}</Link>
                  <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn-outline">{J.signIn}</Link>
                </div>
              ) : me.profile.role !== 'student' ? (
                <Alert tone="warning">{J.notStudent}</Alert>
              ) : membership?.university?.id === info.university.id ? (
                <div className="space-y-4">
                  <Alert tone="success">{fmt(J.alreadyMember, { university })}</Alert>
                  <Link href={me.profile.onboarding_completed ? '/dashboard' : '/onboarding'} className="btn-primary">{J.continue}</Link>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-ink-500">{fmt(J.signedInAs, { name: me.profile.full_name })}</p>
                  {membership?.university && <Alert tone="warning">{fmt(J.switchWarning, { current: membership.university.name, university })}</Alert>}
                  <JoinUniversityForm token={token} university={university} continueHref={me.profile.onboarding_completed ? '/dashboard' : '/onboarding'} />
                </div>
              )}
            </div>
          </section>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
