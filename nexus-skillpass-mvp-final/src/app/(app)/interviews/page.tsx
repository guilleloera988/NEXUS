import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BadgeCheck, Mail, MessagesSquare, PartyPopper } from 'lucide-react';
import { saveInterviewResult, withdrawInterview } from '@/actions/interviews';
import { InterviewAnswer, InterviewOutcome } from '@/components/interview';
import { ReportIncident } from '@/components/report-incident';
import { Alert, Avatar, Badge, EmptyState, PageHeader, type Tone } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/form';
import { ConfirmForm, QuickForm } from '@/components/ui/quick-form';
import { DOT, firstName, formatRelative } from '@/lib/format';
import { fmt, type Locale, type Messages } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { AskedInterview, InterviewResult, InterviewStatus, Interviews, ReceivedInterview } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.interview.list.title };
}

const TONES: Record<InterviewStatus | InterviewResult, Tone> = { waiting: 'gold', sent: 'gold', accepted: 'success', declined: 'neutral', withdrawn: 'neutral', hired: 'dark', not_hired: 'neutral' };

/** The interviews one was asked for, or the ones one's company asked for (migration 20261225000004). */
export default async function InterviewsPage({ searchParams }: PageProps<'/interviews'>) {
  const me = await requireMe();
  if (!['student', 'company'].includes(me.profile.role)) redirect('/dashboard');
  const { t, locale } = await getMessages();
  const L = t.interview.list;
  const data = await read<Interviews>('sp_interviews');
  if (data.side === 'student') {
    const S = L.student;
    return (
      <>
        <PageHeader title={L.title} subtitle={S.subtitle} />
        {!data.open && <Alert className="mb-6">{S.off} <Link href="/my-skillpass?tab=privacy" className="font-semibold underline underline-offset-4">{S.offAction}</Link></Alert>}
        {data.items.length === 0
          ? <EmptyState icon={<MessagesSquare className="size-6" />} title={S.empty} text={S.emptyText} action={<Link href="/my-skillpass" className="btn-primary">{S.emptyAction}</Link>} />
          : <ul className="max-w-3xl space-y-5">{data.items.map((i) => <li key={i.id}><Received i={i} t={t} locale={locale} /></li>)}</ul>}
      </>
    );
  }
  const C = L.company;
  const asked = (await searchParams).asked;
  const latest = data.items[0];
  return (
    <>
      <PageHeader title={L.title} subtitle={C.subtitle} />
      {latest && (asked === 'sent' || asked === 'waiting') && latest.status === asked && (
        <Alert tone="success" className="mb-6 max-w-3xl">{fmt(asked === 'sent' ? t.interview.form.sent : t.interview.form.saved, { name: firstName(latest.student.name) })}</Alert>
      )}
      {data.items.length === 0
        ? <EmptyState icon={<MessagesSquare className="size-6" />} title={C.empty} text={C.emptyText} action={<Link href="/talent" className="btn-primary">{C.emptyAction}</Link>} />
        : <ul className="max-w-3xl space-y-5">{data.items.map((i) => <li key={i.id}><Asked i={i} suffix={me.mode === 'demo' ? `?demo=${me.demoId}` : ''} t={t} locale={locale} /></li>)}</ul>}
    </>
  );
}

const forWhat = (i: ReceivedInterview | AskedInterview, t: Messages) => fmt(t.interview.list.forWhat, { kind: t.interview.kinds[i.kind], position: i.position });
const isReceived = (i: ReceivedInterview | AskedInterview): i is ReceivedInterview => 'contact' in i;
const resultName = (i: ReceivedInterview | AskedInterview, result: InterviewResult, t: Messages) => (isReceived(i) && result === 'hired' ? t.interview.list.yours.hired : t.interview.results[result]);
const State = ({ i, t }: { i: ReceivedInterview | AskedInterview; t: Messages }) => (
  <Badge tone={TONES[i.result ?? i.status]}>{i.result ? resultName(i, i.result, t) : isReceived(i) && i.status === 'sent' ? t.interview.list.yours.sent : t.interview.status[i.status]}</Badge>
);

/** A tap by mistake, or a «no» that turned into a «yes» a month later. */
function ChangeResult({ i, t }: { i: ReceivedInterview | AskedInterview; t: Messages }) {
  if (!i.result) return null;
  const other = i.result === 'hired' ? 'not_hired' : 'hired';
  return (
    <QuickForm action={saveInterviewResult} values={{ interview_id: i.id, result: other }} notice={t.interview.list.resultSaved}>
      <SubmitButton className="btn-ghost btn-sm">{fmt(t.interview.list.changeResult, { result: resultName(i, other, t) })}</SubmitButton>
    </QuickForm>
  );
}

/** The address that comes with a «yes», and the message half written. */
function Write({ email, position, t }: { email: string; position: string; t: Messages }) {
  const L = t.interview.list;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <a href={`mailto:${email}?subject=${encodeURIComponent(fmt(L.subject, { position }))}`} className="btn-primary"><Mail className="size-4" aria-hidden /> {L.email}</a>
      <span className="break-all font-semibold">{email}</span>
    </p>
  );
}

function Received({ i, t, locale }: { i: ReceivedInterview; t: Messages; locale: Locale }) {
  const S = t.interview.list.student;
  const o = i.organization;
  const place = [o.industry && (t.enums.industries as Record<string, string>)[o.industry], o.location].filter(Boolean).join(DOT);
  return (
    <article className="card p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={o.name} tone="dark" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5"><h2 className="text-xl font-bold leading-snug">{fmt(S.wants, { organization: o.name })}</h2><State i={i} t={t} /></div>
          <p className="mt-1 text-lg">{forWhat(i, t)}</p>
        </div>
      </div>
      {i.message && <blockquote className="mt-4 whitespace-pre-line border-l-2 border-gold-400 pl-3.5 text-ink-800">«{i.message}»</blockquote>}
      <div className="mt-4 space-y-1 text-[15px] text-ink-600">
        <p>{[i.contact.name, i.contact.role].filter(Boolean).join(', ')}{i.sent_at && `${DOT}${formatRelative(locale, i.sent_at)}`}</p>
        {place && <p>{place}{o.website && <>{DOT}<a href={o.website} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-ink-300 underline-offset-4">{o.website.replace(/^https:\/\//, '')}</a></>}</p>}
        {o.verified && <p className="flex items-center gap-1.5 font-semibold text-ink-800"><BadgeCheck className="size-4.5 shrink-0 text-gold-600" aria-hidden /> {S.verified}</p>}
      </div>
      {i.status === 'sent' && <div className="mt-5 border-t border-ink-200 pt-5"><InterviewAnswer id={i.id} organization={o.name} /></div>}
      {i.status === 'withdrawn' && <p className="mt-4 text-ink-700">{S.withdrawn}</p>}
      {i.status === 'accepted' && (i.result === 'hired' ? (
        <p className="metal mt-5 flex items-center gap-2.5 rounded-[6px] px-4 py-3 font-bold text-ink-950"><PartyPopper className="size-5 shrink-0" aria-hidden /> {fmt(S.hired, { organization: o.name })}</p>
      ) : (
        <div className="mt-5 border-t border-ink-200 pt-4">
          {i.contact.email && <><p className="text-ink-800">{S.accepted}</p><Write email={i.contact.email} position={i.position} t={t} /></>}
        </div>
      ))}
      {i.status === 'accepted' && !i.result && <div className="mt-5"><InterviewOutcome id={i.id} yes={S.yes} no={S.no} /></div>}
      {i.result && <div className="-ml-3 mt-3"><ChangeResult i={i} t={t} /></div>}
      {(i.status === 'sent' || i.status === 'accepted') && !i.result && <div className="mt-4"><ReportIncident entityType="interview" entityId={i.id} /></div>}
    </article>
  );
}

function Asked({ i, suffix, t, locale }: { i: AskedInterview; suffix: string; t: Messages; locale: Locale }) {
  const C = t.interview.list.company;
  const name = firstName(i.student.name);
  return (
    <article className="card p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={i.student.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5"><h2 className="text-xl font-bold leading-snug">{i.student.name}</h2><State i={i} t={t} /></div>
          <p className="mt-1 text-lg">{forWhat(i, t)}</p>
        </div>
      </div>
      {i.status === 'waiting' && <p className="mt-4 text-ink-700">{fmt(C.waiting, { name })}</p>}
      {i.status === 'sent' && <p className="mt-4 text-ink-700">{C.sent}</p>}
      {i.status === 'declined' && <p className="mt-4 text-ink-700">{fmt(C.declined, { name })}</p>}
      {i.status === 'accepted' && !i.result && (
        <div className="mt-5 border-t border-ink-200 pt-4">
          {i.note && <blockquote className="mb-4 whitespace-pre-line border-l-2 border-gold-400 pl-3.5 text-ink-800">«{i.note}»</blockquote>}
          {i.student.email && <><p className="text-ink-800">{fmt(C.accepted, { name })}</p><Write email={i.student.email} position={i.position} t={t} /></>}
          <div className="mt-5"><InterviewOutcome id={i.id} yes={C.yes} no={C.no} /></div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-600">
        <span>{fmt(C.askedBy, { name: i.asked_by, when: formatRelative(locale, i.created_at) })}</span>
        {i.student.credential && <Link href={`/verify/${i.student.credential}${suffix}`} className="link">{t.interview.page.back}</Link>}
        <ChangeResult i={i} t={t} />
        {(i.status === 'waiting' || i.status === 'sent') && (
          <ConfirmForm action={withdrawInterview} values={{ interview_id: i.id }} notice={C.withdrawnNotice} trigger={C.withdraw} title={C.withdrawTitle} text={fmt(C.withdrawText, { name })} confirm={C.withdraw} />
        )}
      </div>
    </article>
  );
}
