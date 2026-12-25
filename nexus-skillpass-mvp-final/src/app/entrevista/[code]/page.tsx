import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building2, MessagesSquare, SearchX } from 'lucide-react';
import { InterviewForm, TryAsCompany } from '@/components/interview';
import { PublicDemoGuide } from '@/components/public-demo-guide';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { CopyButton } from '@/components/ui/interactive';
import { Avatar, EmptyState } from '@/components/ui/primitives';
import { isCredentialCode } from '@/lib/credentials/code';
import { DOT, firstName, formatHours } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { getMe, publicRead, read } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { legalPending } from '@/lib/server/legal';
import { publicUrl } from '@/lib/server/urls';
import type { InterviewTarget, PublicVerification } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.interview.list.title, robots: { index: false, follow: false } };
}

/** Where «Quiero entrevistar a …» leads (migration 20261225000004): what it takes for whoever opens it, and the request itself. */
export default async function InterviewPage({ params, searchParams }: PageProps<'/entrevista/[code]'>) {
  const code = decodeURIComponent((await params).code).toUpperCase().trim().slice(0, 40);
  const param = (await searchParams).demo;
  const { t, locale } = await getMessages();
  const P = t.interview.page;
  const me = await getMe().catch(() => null);
  const demo = typeof param === 'string' && isUuid(param) ? param : me?.mode === 'demo' ? me.demoId : null;
  const suffix = demo ? `?demo=${demo}` : '';
  const here = `/entrevista/${code}${suffix}`;
  if (me && (await legalPending())) redirect(`/legal/accept?next=${encodeURIComponent(here)}`);
  // A company's account that has not said which company it is finishes that first, and comes back.
  if (me?.profile.role === 'company' && !me.profile.onboarding_completed) redirect('/onboarding');
  // Databases without the migration have no requests: the page says so.
  const [target, credential] = !isCredentialCode(code) ? [null, null] : await Promise.all([
    (me ? read<InterviewTarget | null>('sp_public_interview', { code }) : publicRead<InterviewTarget>('sp_public_interview', { code }, demo)).catch(() => null),
    publicRead<PublicVerification>('sp_public_credential', { code }, demo).catch(() => null),
  ]);
  const name = firstName(target?.name ?? '');
  const organization = target?.organization ?? null;
  const c = credential?.credential;
  const proof = c && [c.confidential ? t.skillpass.confidentialProject : c.challenge_title, plural(t.counts.hoursVerified, formatHours(locale, c.verified_hours))].filter(Boolean).join(DOT);
  const back = <Link href={`/verify/${code}${suffix}`} className="btn-outline">{P.back}</Link>;
  const say = (text: { title: string; text: string }) => ({ title: fmt(text.title, { name }), text: fmt(text.text, { name, organization: organization?.name ?? '' }) });
  const demoOffer = target?.is_demo && target.viewer !== 'company' ? <TryAsCompany next={`/entrevista/${code}`} /> : null;

  let body;
  if (!target) {
    body = <EmptyState page icon={<SearchX className="size-6" />} title={P.missing.title} text={P.missing.text} action={<Link href="/verify" className="btn-primary">{t.publicPages.verifyTitle}</Link>} />;
  } else if (target.viewer === 'self') {
    body = <EmptyState page icon={<MessagesSquare className="size-6" />} {...(target.open ? say(P.self) : { title: t.interview.list.student.off })} action={<div className="flex flex-wrap justify-center gap-2.5">
      {demoOffer ?? <Link href="/interviews" className="btn-primary">{P.seeInterviews}</Link>}<Link href="/my-skillpass?tab=privacy" className="btn-outline">{P.self.settings}</Link></div>} />;
  } else if (!target.open) {
    body = <EmptyState page icon={<MessagesSquare className="size-6" />} {...say(P.closed)} action={back} />;
  } else if (target.viewer === 'member') {
    body = <EmptyState page icon={<Building2 className="size-6" />} {...say(P.member)} action={<CopyButton value={await publicUrl(`/entrevista/${code}`, demo)} label={t.skillpass.copyLink} className="btn-primary" />} />;
  } else if (target.viewer === 'other') {
    body = <EmptyState page icon={<Building2 className="size-6" />} {...say(P.other)} action={demoOffer ?? back} />;
  } else if (organization?.status === 'rejected') {
    body = <EmptyState page icon={<Building2 className="size-6" />} {...say(P.rejected)} action={<Link href="/help#organizations" className="btn-primary">{P.rejected.action}</Link>} />;
  } else {
    body = (
      <>
        <Link href={`/verify/${code}${suffix}`} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"><ArrowLeft className="size-4" aria-hidden /> {P.back}</Link>
        <h1 className="mt-3 text-[2.25rem] font-extrabold leading-[1.05] sm:text-5xl">{fmt(P.title, { name })}</h1>
        <div className="mt-6 flex items-center gap-3.5 border-l-2 border-gold-400 pl-4">
          <Avatar name={target.name} />
          <div className="min-w-0"><p className="font-bold">{target.name}</p>{proof && <p className="text-[15px] text-ink-600">{proof}</p>}</div>
        </div>
        {target.viewer === 'visitor' ? (
          <>
            <p className="mt-7 text-lg text-ink-700">{demoOffer ? P.demo : P.visitor}</p>
            {demoOffer ? <div className="mt-6">{demoOffer}</div> : (
              <div className="mt-6 flex flex-wrap gap-3 max-sm:[&>*]:w-full">
                <Link href={`/signup?type=company&credential=${code}`} className="btn-primary btn-lg">{P.signUp} <ArrowRight className="size-5" aria-hidden /></Link>
                <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn-outline btn-lg">{P.signIn}</Link>
              </div>
            )}
            <ol className="mt-12 space-y-6 border-t border-ink-200 pt-8">
              {P.steps.map((step, i) => (
                <li key={step.title} className="flex gap-4"><span aria-hidden className="hex figure grid h-12 shrink-0 place-items-center bg-gold-400 text-lg">{i + 1}</span>
                  <div><h2 className="text-lg font-bold leading-snug">{fmt(step.title, { name })}</h2><p className="text-ink-700">{step.text}</p></div></li>
              ))}
            </ol>
          </>
        ) : target.can_ask && organization ? (
          <div className="card card-pad mt-7"><InterviewForm name={target.name} organization={organization} code={code} /></div>
        ) : (
          <div className="card card-pad mt-7">
            <p className="text-lg font-bold">{target.request && fmt(P.asked, { status: t.interview.status[target.request.status], position: target.request.position })}</p>
            <p className="mt-1 text-ink-700">{target.request?.status === 'declined' ? t.errors.interview_too_soon : t.errors.interview_already_asked}</p>
            <Link href="/interviews" className="btn-primary mt-5">{P.seeInterviews} <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <PublicHeader />
      <PublicDemoGuide />
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">{body}</main>
      <PublicFooter />
    </>
  );
}
