import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowRight, BadgeCheck, CalendarX2, FlaskConical } from 'lucide-react';
import { ChallengeCompetencies, ChallengeDeliverables, ChallengeTerms, ChallengeTexts, FactList, challengeFacts } from '@/components/challenge-sections';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { Alert, Card, EmptyState } from '@/components/ui/primitives';
import { DOT, formatDate } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { getMe, publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { shareMeta } from '@/lib/server/share-image';
import type { PublicChallenge } from '@/lib/types';

const demoOf = (value: unknown) => (typeof value === 'string' && isUuid(value) ? value : null);
/** Databases without migration 20261225000001 have no public pages: the challenge asks to sign in, as it always did. */
const load = (id: string, demo: string | null) => (isUuid(id) ? publicRead<PublicChallenge>('sp_public_challenge', { id }, demo).catch(() => null) : null);

export async function generateMetadata({ params, searchParams }: PageProps<'/retos/[id]'>): Promise<Metadata> {
  const { t, locale } = await getMessages();
  const S = t.sharePreview.challenge;
  const { id } = await params;
  const demo = demoOf((await searchParams).demo);
  const c = await load(id, demo);
  return {
    title: c ? `${c.title} · ${c.organization.name}` : t.nav.challenges,
    // It goes to whoever gets the link; it is not a page for search engines.
    robots: { index: false, follow: false },
    ...(c && !c.closed && shareMeta(locale, {
      title: fmt(S.title, { title: c.title }), image: `/og/retos/${id}${demo ? `?demo=${demo}` : ''}`,
      description: fmt(S.text, { company: c.organization.name, weeks: plural(t.counts.weeks, c.duration_weeks), modality: t.enums.modality[c.modality].toLowerCase() }),
    })),
  };
}

/** What anybody with the link reads of a challenge, and the way from there to applying (migration 20261225000001). */
export default async function PublicChallengePage({ params, searchParams }: PageProps<'/retos/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const demo = demoOf((await searchParams).demo);
  const inside = `/challenges/${id}`;
  const me = await getMe().catch(() => null);
  // Students go straight to where they can apply. The company sees its page as everybody does.
  if (me?.profile.role === 'student' && me.profile.onboarding_completed) redirect(inside);
  const c = await load(id, demo);
  if (!c) redirect(me ? inside : `/login?next=${encodeURIComponent(inside)}`);
  const { t, locale } = await getMessages();
  const R = t.publicChallenge;
  const student = !me || me.profile.role === 'student';
  const signUp = `/signup?type=student&challenge=${id}`;
  const demoBadge = c.is_demo && <p className="mb-5 inline-flex items-center gap-2 bg-gold-400 px-3 py-1 text-sm font-semibold text-ink-950"><FlaskConical className="size-4" aria-hidden /> {t.demo.badge}</p>;

  if (c.closed) {
    return (
      <>
        <PublicHeader />
        <main id="main" className="mx-auto max-w-2xl px-4 py-16 sm:py-24">
          {demoBadge}
          <EmptyState page icon={<CalendarX2 className="size-6" />} title={R.closedTitle} text={fmt(R.closedText, { title: c.title, company: c.organization.name })}
            action={<Link href={me ? '/dashboard' : '/signup?type=student'} className="btn-primary btn-lg">{me ? t.nav.dashboard : R.closedAction}</Link>} />
        </main>
        <PublicFooter />
      </>
    );
  }
  const apply = !me
    ? <Link href={signUp} className="btn-primary btn-lg">{c.open ? R.apply : R.getReady} <ArrowRight className="size-5" aria-hidden /></Link>
    : me.profile.role === 'student' ? <Link href="/onboarding" className="btn-primary btn-lg">{R.finishProfile} <ArrowRight className="size-5" aria-hidden /></Link> : null;
  const facts = challengeFacts(c, t, locale, { places: c.open ? plural(R.placesLeft, c.places_left) : undefined });
  return (
    <>
      <PublicHeader />
      <main id="main">
        <section className="negra remate relative bg-ink-950 pb-20 text-white sm:pb-24">
          <div className="panal absolute inset-0" aria-hidden />
          <div className="relative mx-auto max-w-[80rem] px-5 pt-12 sm:px-10 sm:pt-16">
            {demoBadge}
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold text-gold-400">{c.open ? R.open : R.soon}
              <span className="inline-flex items-center gap-1.5 text-white">{c.organization.name} <BadgeCheck className="size-5 text-gold-400" aria-label={t.challenges.verifiedOrg} /></span>
            </p>
            <h1 className="revelar mt-3 max-w-4xl text-[2.25rem] font-extrabold leading-[1.05] text-white sm:text-[3.5rem]">{c.title}</h1>
            {c.summary && <p className="mt-4 max-w-2xl text-lg text-ink-200">{c.summary}</p>}
            {student ? (
              <>
                <div className="mt-8 flex flex-wrap gap-3 max-sm:[&_.btn-lg]:w-full">
                  {apply}
                  {!me && <Link href={`/login?next=${encodeURIComponent(inside)}`} className="btn-outline btn-linea btn-lg">{t.joinLink.signIn}</Link>}
                </div>
                <p className="mt-4 max-w-xl text-[15px] text-ink-300">{c.open ? R.applyNote : R.soonNote}</p>
              </>
            ) : <Alert tone="gold" className="mt-8 max-w-2xl">{R.preview} <Link href={inside} className="font-semibold underline underline-offset-4">{t.challenges.viewChallenge}</Link></Alert>}
          </div>
        </section>

        <div className="mx-auto grid max-w-[80rem] items-start gap-10 px-5 py-12 sm:px-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-9">
            <ChallengeTexts c={c} t={t} />
            <ChallengeDeliverables items={c.deliverables} t={t} locale={locale} />
            <ChallengeCompetencies items={c.competencies} t={t} locale={locale} />
            <ChallengeTerms c={c} t={t} />
          </div>
          <div className="space-y-5 lg:sticky lg:top-24">
            <Card title={t.common.details}><FactList facts={facts} /></Card>
            <Card title={c.organization.name}>
              <p className="text-[15px] text-ink-600">{[c.organization.industry && (t.enums.industries as Record<string, string>)[c.organization.industry], c.organization.location].filter(Boolean).join(DOT)}</p>
              {c.organization.description && <p className="mt-2 line-clamp-6 whitespace-pre-line text-[15px] text-ink-800">{c.organization.description}</p>}
              <p className="mt-3 flex items-start gap-2 text-sm text-ink-600"><BadgeCheck className="size-4.5 shrink-0 text-gold-600" aria-hidden /> {R.verified}</p>
            </Card>
          </div>
        </div>

        {student && (
          <section className="border-t border-ink-200 bg-ink-50">
            <div className="mx-auto max-w-[80rem] px-5 py-14 sm:px-10">
              <h2 className="text-2xl font-extrabold sm:text-3xl">{R.howTitle}</h2>
              <ol className="mt-7 grid gap-x-10 gap-y-7 md:grid-cols-3">
                {R.how.map((step, i) => (
                  <li key={step.title} className="flex gap-4"><span aria-hidden className="hex figure grid h-12 shrink-0 place-items-center bg-gold-400 text-lg">{i + 1}</span><div><h3 className="text-lg font-bold leading-snug">{step.title}</h3><p className="mt-1 text-ink-700">{fmt(step.text, { date: formatDate(locale, c.start_date) })}</p></div></li>
                ))}
              </ol>
              <div className="mt-9">{apply}</div>
            </div>
          </section>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
