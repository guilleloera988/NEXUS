import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, FlaskConical, LinkIcon } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { JoinUniversityForm } from '@/components/university-join-link';
import { Alert, EmptyState } from '@/components/ui/primitives';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { isJoinToken } from '@/lib/join-link';
import { getMe, publicRead, read } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { legalPending } from '@/lib/server/legal';
import { shareMeta } from '@/lib/server/share-image';
import type { MyUniversity, PublicJoinLink } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function load(token: string, demo: string | null) {
  if (!isJoinToken(token)) return null;
  // Databases without migration 20261203000001 have no links: the page says the link is not valid.
  return publicRead<PublicJoinLink>('sp_public_join_link', { token }, demo).catch(() => null);
}

const demoOf = (value: unknown) => (typeof value === 'string' && isUuid(value) ? value : null);

export async function generateMetadata({ params, searchParams }: PageProps<'/join/[token]'>): Promise<Metadata> {
  const { t, locale } = await getMessages();
  const { token } = await params;
  const demo = demoOf((await searchParams).demo);
  const info = await load(token, demo);
  const title = info ? fmt(t.joinLink.pageTitle, { university: info.university.name }) : t.joinLink.invalidTitle;
  return {
    title,
    robots: { index: false, follow: false },
    ...(info && shareMeta(locale, { title, description: t.joinLink.pageIntro, image: `/og/join/${token}${demo ? `?demo=${demo}` : ''}` })),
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
      <main id="main">
        {!info ? (
          <section className="mx-auto max-w-2xl px-4 py-16 sm:py-24">
            <EmptyState page icon={<LinkIcon className="size-6" />} title={J.invalidTitle} text={J.invalidText} action={<Link href="/signup?type=student" className="btn-primary">{J.signUp}</Link>} />
          </section>
        ) : (
          <>
            <section className="negra remate relative overflow-hidden bg-ink-950 pb-20 text-white">
              <div className="panal absolute inset-0" aria-hidden />
              <div className="relative mx-auto max-w-[80rem] px-5 py-14 sm:px-10 sm:py-20">
                {info.university.is_demo && <p className="mb-5 inline-flex items-center gap-2 bg-gold-400 px-3 py-1 text-sm font-semibold text-ink-950"><FlaskConical className="size-4" aria-hidden /> {t.demo.badge}</p>}
                <h1 className="revelar max-w-4xl text-[2.5rem] font-extrabold leading-[1.03] text-white sm:text-6xl">{fmt(J.pageTitle, { university })}</h1>
                <p className="mt-5 max-w-2xl text-lg text-ink-200">{J.pageIntro}</p>
                <div className="mt-8">
                  {!me ? (
                    <div className="flex flex-wrap gap-3">
                      <Link href={`/signup?type=student&join=${token}`} className="btn-primary btn-lg">{J.signUp} <ArrowRight className="size-5" aria-hidden /></Link>
                      <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn-outline btn-linea btn-lg">{J.signIn}</Link>
                    </div>
                  ) : me.profile.role !== 'student' ? (
                    <Alert tone="warning">{J.notStudent}</Alert>
                  ) : membership?.university?.id === info.university.id ? (
                    <div className="space-y-4">
                      <Alert tone="success">{fmt(J.alreadyMember, { university })}</Alert>
                      <Link href={me.profile.onboarding_completed ? '/dashboard' : '/onboarding'} className="btn-primary btn-lg">{J.continue}</Link>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {membership?.university && <Alert tone="warning">{fmt(J.switchWarning, { current: membership.university.name, university })}</Alert>}
                      <JoinUniversityForm token={token} university={university} continueHref={me.profile.onboarding_completed ? '/dashboard' : '/onboarding'} />
                      <p className="text-sm text-ink-300">{fmt(J.signedInAs, { name: me.profile.full_name })}</p>
                    </div>
                  )}
                </div>
                {!me && <p className="mt-6 max-w-xl text-[15px] text-gold-300">{how}</p>}
              </div>
            </section>
            <section className="mx-auto max-w-[80rem] px-5 py-12 sm:px-10">
              <ol className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
                {t.landing.roles.student.steps.map((step, i) => (
                  <li key={step.title} className="flex gap-4"><span aria-hidden className="hex figure grid h-12 shrink-0 place-items-center bg-gold-400 text-lg">{i + 1}</span><div><h2 className="text-lg font-bold leading-snug">{step.title}</h2><p className="mt-1 text-ink-700">{step.text}</p></div></li>
                ))}
              </ol>
            </section>
          </>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
