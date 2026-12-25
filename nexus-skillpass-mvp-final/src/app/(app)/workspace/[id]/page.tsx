import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, Award, BadgeCheck, CheckCircle2, Circle, CircleDot, ClipboardCheck, Clock, ExternalLink, FileText, Flag, Globe, ListTodo, Lock, Paperclip, Plus, Send, Trash2,
} from 'lucide-react';
import { deleteEvidence, deleteTask, deleteVath, setEvidenceVisibility, setTaskStatus } from '@/actions/workspace';
import { ReportIncident } from '@/components/report-incident';
import { EvidenceDialog, ProgressDialog, SubmitDialog, TaskDialog, VathDialog } from '@/components/workspace/forms';
import { SubmitButton } from '@/components/ui/form';
import { Alert, Avatar, Badge, Card, EmptyState, Figures, HexIcon, HexProgress, LinkTabs, NextStep, StatusBadge } from '@/components/ui/primitives';
import { ConfirmForm, QuickForm } from '@/components/ui/quick-form';
import { DOT, competencyName, formatBytes, formatDate, formatDateTime, formatHours, formatPeriod, formatRelative, mexicoToday, sameText } from '@/lib/format';
import { hoursFrom, startsLater, toCorrect } from '@/lib/progress';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { maxUploadBytes } from '@/lib/server/env';
import { supportMailto } from '@/lib/support';
import type { Evidence, GoodOutcome, Workspace } from '@/lib/types';

const TABS = ['overview', 'progress', 'tasks', 'validation'] as const;
type Tab = (typeof TABS)[number];
/** The tabs there were until December 2026: notices and e-mails already sent link to them. */
const OLD_TABS: Record<string, Tab> = { evidence: 'progress', vath: 'progress', team: 'overview' };

export async function generateMetadata({ params }: PageProps<'/workspace/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getMessages();
  const data = /^[0-9a-f-]{36}$/i.test(id) ? await read<Workspace | null>('sp_workspace', { challenge_id: id }).catch(() => null) : null;
  return { title: data?.challenge ? `${data.challenge.title} · ${t.nav.workspace}` : t.nav.workspace };
}

const ACTIVITY_ICONS: Record<string, typeof Plus> = {
  task_created: Plus, task_status_changed: ListTodo, evidence_added: Paperclip, validation_requested: Send, validation_completed: ClipboardCheck, credential_issued: Award, challenge_status_changed: Flag,
};

function activityDetail(t: Messages, a: Workspace['activity'][number]) {
  // The same word means different things ("accepted", "in_progress"): each action has its own list of states.
  const states: Record<string, string> = a.action === 'application_decided' ? t.status.application : a.action === 'task_status_changed' ? t.status.task : t.status.challenge;
  return a.details.title ?? (a.details.outcome ? (t.status.outcome as Record<string, string>)[a.details.outcome] : a.details.status ? states[a.details.status] ?? '' : '');
}

type Entry = Workspace['vath'][number];

/** Opens a piece of evidence, wherever it lives. */
function EvidenceLink({ e, children, className }: { e: Evidence; children: ReactNode; className: string }) {
  return e.has_file ? <a href={`/api/evidence/${e.id}/file`} target="_blank" rel="noopener" className={className}>{children}</a>
    : e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className={className}>{children}</a> : null;
}

/** One entry of work: what was done, how long it took, what backs it and what the supervisor said. */
function ProgressEntry({ v, evidence, showStudent, t, locale, actions }: { v: Entry; evidence: Evidence[]; showStudent: boolean; t: Messages; locale: Locale; actions?: ReactNode }) {
  const V = t.workspace.vath;
  const adjusted = v.verified_hours !== null && Number(v.verified_hours) !== Number(v.submitted_hours);
  // Entries from the single form repeat their first sentence as the title: once is enough.
  const more = !sameText(v.description, v.activity);
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-5 py-4 sm:px-6">
      <div className="min-w-0">
        <p className="font-bold leading-snug text-ink-950">{v.activity}</p>
        <p className="mt-0.5 text-sm text-ink-500">{formatDate(locale, v.activity_date)}{showStudent ? `\u00a0· ${v.student_name}` : ''}</p>
      </div>
      <div className="text-right">
        <p className="figure text-xl leading-none text-ink-950">{formatHours(locale, v.verified_hours ?? v.submitted_hours)} h</p>
        {adjusted && <p className="mt-1 text-[13px] text-ink-500">{fmt(V.outOf, { hours: formatHours(locale, v.submitted_hours) })}</p>}
      </div>
      <div className="col-span-2 space-y-2">
        {more && <p className="text-[15px] text-ink-700">{v.description}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={v.status} label={t.status.vath[v.status]} />
          {evidence.map((e) => (
            <EvidenceLink key={e.id} e={e} className="inline-flex min-h-8 max-w-full items-center gap-1.5 text-sm font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4 hover:text-ink-950 hover:decoration-gold-500">
              <Paperclip className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{e.title}</span>
            </EvidenceLink>
          ))}
          {actions && <span className="ml-auto flex items-center">{actions}</span>}
        </div>
        {v.validation_comment && <p className="border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700"><span className="font-semibold">{V.comment}:</span> {v.validation_comment}</p>}
      </div>
    </li>
  );
}

/** The student's credential for this challenge, or the news that it was revoked. */
function CredentialNotice({ credential, t }: { credential: NonNullable<Workspace['credential']>; t: Messages }) {
  const V = t.workspace.validation;
  const revoked = credential.status === 'revoked';
  return (
    <Alert tone={revoked ? 'warning' : 'success'} title={revoked ? V.revokedTitle : V.credentialTitle}>
      {fmt(revoked ? V.revokedText : V.credentialText, { code: credential.code })} <Link href="/my-skillpass" className="link ml-1">{V.viewCredential}</Link>
    </Alert>
  );
}

export default async function WorkspacePage({ params, searchParams }: PageProps<'/workspace/[id]'>) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireMe();
  const data = await read<Workspace | null>('sp_workspace', { challenge_id: id });
  if (!data) notFound();
  const { t, locale } = await getMessages();
  const W = t.workspace;
  if (data.forbidden) {
    return <EmptyState icon={<Lock className="size-6" />} title={t.errors.forbiddenTitle} text={t.errors.forbiddenText} action={<Link href={`/challenges/${id}`} className="btn-primary btn-sm">{t.challenges.viewChallenge}</Link>} />;
  }
  const c = data.challenge;
  const reviewer = data.role_view === 'reviewer';
  const tab: Tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as Tab) : OLD_TABS[String(sp.tab)] ?? 'overview';
  const active = data.my_assignment?.status === 'active' && !['completed', 'archived'].includes(c.status);
  const locked = ['completed', 'archived'].includes(c.status);
  // Once it finished, whether the company said that the result was useful (databases without migration 20261225000002 do not know).
  const good = !reviewer && locked && tab === 'overview' ? await read<GoodOutcome | null>('sp_challenge_outcome', { challenge_id: id }).catch(() => null) : null;
  // Accepted before the challenge begins: say from when hours count instead of offering a form that refuses every date.
  const soon = active && startsLater(c.start_date, mexicoToday());
  const dates = { date: formatDate(locale, c.start_date), from: formatDate(locale, hoursFrom(c.start_date)), supervisor: c.supervisor?.full_name ?? t.roles.supervisor };

  const mineVath = data.vath.filter((v) => v.is_mine);
  const scopeVath = reviewer ? data.vath : mineVath;
  const sum = (status: string[]) => scopeVath.filter((v) => status.includes(v.status)).reduce((a, v) => a + Number(status.includes('verified') || status.includes('adjusted') ? v.verified_hours ?? 0 : v.submitted_hours), 0);
  const verified = sum(['verified', 'adjusted']);
  const pending = sum(['submitted']);
  const draftVath = mineVath.filter((v) => v.status === 'draft');
  const draft = draftVath.reduce((a, v) => a + Number(v.submitted_hours), 0);
  const draftEvidence = data.evidence.filter((e) => e.is_mine && e.status === 'draft').length;
  const tasksDone = data.tasks.filter((x) => x.status === 'done').length;
  const deliverablesDone = data.deliverables.filter((d) => (d.evidence_approved ?? 0) > 0).length;
  // Tasks measure the work under way; once the company has verified the experience, it is complete whatever the board says.
  const verifiedExperience = reviewer
    ? data.team.length > 0 && data.team.every((m) => m.status === 'completed')
    : data.my_assignment?.status === 'completed';
  const progressPct = verifiedExperience ? 100 : data.tasks.length ? Math.round((tasksDone / data.tasks.length) * 100) : 0;
  const competencyById = new Map(data.competencies.map((k) => [k.id, k]));
  const myRequests = reviewer ? data.requests : data.requests.filter((r) => r.student_id === me.profile.id);
  const myAssessments = reviewer ? data.assessments : data.assessments.filter((a) => a.student_id === me.profile.id);
  const evidenceById = new Map(data.evidence.map((e) => [e.id, e]));
  const evidenceOf = (v: Entry) => v.evidence_ids.map((eid) => evidenceById.get(eid)).filter((e) => e !== undefined);
  const maxMb = Math.round(maxUploadBytes() / 1024 / 1024);
  const team = data.team.filter((m) => m.status === 'active');
  const publicationAllowed = c.publication_policy === 'public_allowed';
  const supervisor = c.supervisor?.full_name ?? t.roles.supervisor;
  const unsent = !reviewer && active && (draftVath.length > 0 || draftEvidence > 0);
  const drafts = { vath: plural(t.counts.vathEntries, draftVath.length), hours: formatHours(locale, draft), evidence: plural(t.counts.evidence, draftEvidence), supervisor };
  const waiting = reviewer ? data.requests.filter((r) => r.status === 'pending') : [];
  const compact = tab !== 'overview';
  const logProgress = (className?: string) => (
    <ProgressDialog challengeId={c.id} me={me.profile.id} tasks={data.tasks} deliverables={data.deliverables} evidence={data.evidence} competencies={data.competencies}
      publicationAllowed={publicationAllowed} maxMb={maxMb} supervisor={supervisor} from={hoursFrom(c.start_date) ?? undefined} startOpen={sp.new === '1' && tab === 'progress'} className={className} />
  );
  // What the supervisor sent back goes before anything else.
  const back = active ? toCorrect(data.evidence) : [];
  const evidenceForm = { challengeId: c.id, deliverables: data.deliverables, tasks: data.tasks, competencies: data.competencies, publicationAllowed, maxMb, supervisor };
  const correct = (className: string, opens = false) => <EvidenceDialog {...evidenceForm} previous={back[0]} trigger={W.now.correct.action} startOpen={opens && sp.fix === '1'} className={className} />;
  const correction = back[0] && { title: fmt(W.now.correct.title, { supervisor }), text: [back[0].review_comment ? fmt(W.now.correct.text, { comment: back[0].review_comment }) : '', fmt(W.now.correct.about, { evidence: back[0].title })].filter(Boolean).join(' ') };
  const send = (className?: string) => <SubmitDialog challengeId={c.id} draftVath={draftVath.length} draftHours={draft} draftEvidence={draftEvidence} supervisor={supervisor} className={className} />;

  return (
    <>
      <Link href={reviewer ? `/challenges/${c.id}` : '/challenges?scope=participating'} transitionTypes={['navegar']} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950">
        <ArrowLeft className="size-4" aria-hidden /> {reviewer ? t.challenges.viewChallenge : t.nav.myChallenges}
      </Link>

      {/* Next to the title, the progress; the objective goes under both on phones and beside it on wider screens. */}
      <header className={compact ? 'mb-4' : 'mb-6 grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-3'}>
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge status={c.status} label={t.status.challenge[c.status]} />
            {reviewer && <Badge tone="dark">{W.reviewerView}</Badge>}
          </div>
          <h1 className={`font-extrabold leading-tight ${compact ? 'text-xl sm:text-2xl' : 'text-[1.75rem] sm:text-[2.125rem]'}`}>{c.title}</h1>
          {!compact && <p className="mt-1.5 text-ink-600">{c.organization?.name}&nbsp;· {formatPeriod(locale, c.start_date, c.end_date)}</p>}
        </div>
        {!compact && (
          <>
            <div className="sm:row-span-2"><HexProgress value={progressPct} label={`${progressPct}%`} sublabel={W.progress} size={104} /></div>
            <p className="max-w-3xl text-ink-800 max-sm:col-span-2">{c.objective}</p>
          </>
        )}
      </header>

      <LinkTabs label={c.title} active={tab} tabs={TABS.map((k) => ({
        key: k, href: `/workspace/${c.id}?tab=${k}`, label: k === 'validation' && reviewer ? t.nav.validations : W.tabs[k],
        count: k === 'tasks' ? data.tasks.length - tasksDone : k === 'progress' ? draftVath.length : k === 'validation' && reviewer ? waiting.length : undefined,
      }))} />

      {tab === 'overview' && (
        <div className="space-y-8">
          {locked && !reviewer && data.my_assignment?.status === 'active' && !data.credential && (
            <Alert tone="warning" title={W.now.over.title}>
              {fmt(W.now.over.text, { supervisor })} <a href={supportMailto(t.help.contact.mailSubject)} className="font-bold underline underline-offset-4">{W.now.over.action}</a>
            </Alert>
          )}
          {good && (
            <section className="metal rounded-[8px] p-5 text-ink-950 sm:p-6">
              <h2 className="text-xl font-bold leading-tight">{fmt(t.outcome.good.title, { organization: c.organization?.name ?? '' })}</h2>
              {good.quote && <blockquote className="mt-2 text-lg leading-snug">«{good.quote}»</blockquote>}
              <p className="mt-2">{t.outcome.good.text}</p>
            </section>
          )}
          {reviewer ? waiting.length > 0 && (
            <NextStep label={W.now.label} title={fmt(W.now.review.title, { validations: plural(t.counts.validationsPending, waiting.length) })} text={W.now.review.text}
              action={<Link href={waiting.length === 1 ? `/validations/${waiting[0].id}` : '/validations'} transitionTypes={['navegar']} className="btn-primary btn-lg">{t.validations.review} <ArrowRight className="size-5" aria-hidden /></Link>} />
          ) : data.credential ? <CredentialNotice credential={data.credential} t={t} /> : active && (
            correction ? <NextStep label={W.now.label} title={correction.title} text={correction.text} action={correct('btn-primary btn-lg')} />
            : soon && !unsent ? <NextStep label={W.now.label} title={fmt(W.now.soon.title, dates)} text={fmt(W.now.soon.text, dates)} />
            : <NextStep label={W.now.label} title={unsent ? W.validation.unsentTitle : pending > 0 ? W.now.waiting.title : W.now.log.title}
              text={unsent ? fmt(W.validation.unsentText, drafts) : pending > 0 ? fmt(W.now.waiting.text, { supervisor, hours: plural(t.counts.hours, formatHours(locale, pending)) }) : W.now.log.text}
              action={<>{unsent && send('btn-primary btn-lg')}{logProgress(unsent ? 'btn-outline btn-linea btn-lg' : 'btn-primary btn-lg')}</>} />
          )}

          <section aria-labelledby="hitos">
            <h2 id="hitos" className="mb-4 text-lg font-bold">{W.milestones}</h2>
            <ol className="grid gap-x-3 lg:auto-cols-fr lg:grid-flow-col">
              {data.deliverables.map((d, n) => {
                const done = (d.evidence_approved ?? 0) > 0;
                const started = (d.evidence_total ?? 0) > 0;
                return (
                  <li key={d.id} className="relative flex items-start gap-3.5 pb-5 last:pb-0 lg:flex-col lg:pb-0">
                    {n < data.deliverables.length - 1 && <span aria-hidden className={`absolute left-[1.05rem] top-9 h-[calc(100%-2rem)] w-0.5 lg:left-10 lg:top-5 lg:h-0.5 lg:w-[calc(100%-1.75rem)] ${done ? 'bg-gold-400' : 'bg-ink-200'}`} />}
                    <span aria-hidden className={`hex relative grid h-10 shrink-0 place-items-center font-display text-sm font-bold ${done ? 'bg-gold-400 text-ink-950' : started ? 'bg-ink-950 text-gold-400' : 'bg-ink-200 text-ink-600'}`}>
                      {done ? <BadgeCheck className="size-4.5" /> : n + 1}
                    </span>
                    <div className="min-w-0 lg:pr-4">
                      <p className="font-semibold leading-snug text-ink-950">{d.title}</p>
                      <p className="mt-0.5 text-sm text-ink-500">{[done ? W.milestoneDone : started ? W.milestoneStarted : null, d.due_date && formatDate(locale, d.due_date)].filter(Boolean).join(DOT)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <Figures items={[
            { label: W.stats.verified, value: formatHours(locale, verified), accent: true },
            { label: W.stats.pending, value: formatHours(locale, pending) },
            { label: W.stats.tasks, value: `${tasksDone}/${data.tasks.length}`, href: `/workspace/${c.id}?tab=tasks` },
            { label: W.stats.deliverables, value: `${deliverablesDone}/${data.deliverables.length}` },
          ]} />

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <Card title={W.team.title}>
              <ul className="space-y-4">
                {c.supervisor && (
                  <li className="flex items-center gap-3"><Avatar name={c.supervisor.full_name} tone="dark" /><div className="min-w-0"><p className="font-semibold">{c.supervisor.full_name}</p><p className="text-sm text-ink-500">{[W.team.supervisor, c.supervisor.headline].filter(Boolean).join(DOT)}</p></div></li>
                )}
                {data.team.map((m) => (
                  <li key={m.assignment_id} className="flex items-center gap-3">
                    <Avatar name={m.full_name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{m.full_name} {m.is_me && <span className="font-normal text-ink-500">{W.team.you}</span>}</p>
                      <p className="text-sm text-ink-500">{m.team_role || m.career}</p>
                    </div>
                    <div className="text-right text-sm">
                      {m.verified_hours !== null && <p className="font-semibold text-ink-800">{formatHours(locale, m.verified_hours)} h</p>}
                      {m.credential_code ? <p className="font-mono text-[13px] text-ink-500">{m.credential_code}</p> : m.status !== 'active' && <StatusBadge status={m.status} label={t.status.assignment[m.status as keyof typeof t.status.assignment]} />}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={W.activity}>
              {data.activity.length === 0 ? <p className="text-ink-500">{W.noActivity}</p> : (
                <ul className="space-y-3.5">
                  {data.activity.slice(0, 5).map((a, n) => {
                    const Icon = ACTIVITY_ICONS[a.action] ?? CircleDot;
                    const detail = activityDetail(t, a);
                    return (
                      <li key={n} className="flex gap-3 text-[15px]">
                        <HexIcon tone="neutral" className="h-8"><Icon className="size-3.5" /></HexIcon>
                        <div className="min-w-0">
                          <p className="leading-snug text-ink-800"><span className="font-semibold">{a.actor_name ?? '—'}</span> {(W.actions as Record<string, string>)[a.action] ?? a.action}{detail ? `: ${detail}` : ''}</p>
                          <p className="text-[13px] text-ink-500">{formatRelative(locale, a.created_at)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
          <ReportIncident entityType="challenge" entityId={c.id} />
        </div>
      )}

      {tab === 'progress' && (
        <div className="space-y-6">
          {correction && (
            <div className="flex flex-col gap-4 metal rounded-[8px] p-5 text-ink-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div><p className="font-display text-lg font-bold">{correction.title}</p><p>{correction.text}</p></div>
              {correct('btn-dark shrink-0', true)}
            </div>
          )}
          {unsent && (
            <div className="flex flex-col gap-4 metal rounded-[8px] p-5 text-ink-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div><p className="font-display text-lg font-bold">{W.validation.unsentTitle}</p><p>{fmt(W.validation.unsentText, drafts)}</p></div>
              {send('btn-dark shrink-0')}
            </div>
          )}
          {soon && <Alert tone="gold" title={fmt(W.now.soon.title, dates)}>{fmt(W.now.soon.text, dates)}</Alert>}
          <Card title={W.vath.title} action={active && !soon ? logProgress() : undefined} bodyClassName="">
            <dl className="flex flex-wrap gap-x-7 gap-y-1 px-5 pb-4 text-[15px] sm:px-6">
              {[[W.stats.verified, verified], [W.stats.pending, pending], ...(reviewer ? [] : [[W.stats.draft, draft]])].map(([label, value]) => (
                <div key={label} className="flex gap-1.5"><dt className="text-ink-600">{label}:</dt><dd className="font-bold tabular-nums">{formatHours(locale, value)} h</dd></div>
              ))}
            </dl>
            {scopeVath.length === 0 ? <div className="px-5 pb-5 sm:px-6"><EmptyState icon={<Clock className="size-6" />} title={W.vath.empty} text={reviewer ? undefined : W.vath.emptyText} /></div> : (
              <ul className="divide-y divide-ink-200 border-t border-ink-200" aria-label={W.vath.title}>
                {scopeVath.map((v) => (
                  <ProgressEntry key={v.id} v={v} evidence={evidenceOf(v)} showStudent={reviewer} t={t} locale={locale} actions={v.is_mine && v.status === 'draft' && active ? (
                    <>
                      <VathDialog challengeId={c.id} tasks={data.tasks} evidence={data.evidence} entry={v} />
                      <ConfirmForm action={deleteVath} values={{ id: v.id }} notice={W.vath.deleted} title={W.vath.deleteTitle} text={fmt(W.vath.deleteText, { activity: v.activity, hours: formatHours(locale, v.submitted_hours) })} confirm={t.common.delete}
                        trigger={<Trash2 className="size-4" aria-hidden />} triggerLabel={`${t.common.delete}: ${v.activity}`} />
                    </>
                  ) : undefined} />
                ))}
              </ul>
            )}
          </Card>

          <Card title={W.evidence.title} action={active ? <EvidenceDialog {...evidenceForm} /> : undefined}>
            <p className="-mt-1 mb-4 max-w-3xl text-[15px] text-ink-600">{reviewer ? W.evidence.helpReviewer : W.evidence.help}</p>
            {data.evidence.length === 0 ? <p className="text-ink-500">{W.evidence.empty}</p> : (
              <ul className="grid gap-4 md:grid-cols-2">
                {data.evidence.map((e) => (
                  <li key={e.id} className="flex flex-col rounded-[6px] border border-ink-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold leading-snug text-ink-950">{e.title}{e.version > 1 && <span className="font-normal text-ink-500"> {fmt(W.evidence.version, { n: e.version })}</span>}</p>
                        <p className="mt-0.5 break-words text-[13px] text-ink-500">{[t.enums.evidenceKind[e.kind], e.file_name, e.size_bytes ? formatBytes(e.size_bytes) : null, e.is_mine ? null : fmt(W.evidence.by, { name: e.student_name })].filter(Boolean).join(DOT)}</p>
                      </div>
                      <StatusBadge status={e.status} label={t.status.evidence[e.status]} />
                    </div>
                    {e.description && !sameText(e.description, e.title) && <p className="mt-2 line-clamp-3 text-[15px] text-ink-700">{e.description}</p>}
                    {e.competency_ids.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">{e.competency_ids.map((cid) => <Badge key={cid} tone="neutral">{competencyName(locale, competencyById.get(cid))}</Badge>)}</div>
                    )}
                    {e.review_comment && <p className="mt-3 border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700"><span className="font-semibold">{W.evidence.reviewComment}:</span> {e.review_comment}</p>}
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
                      <EvidenceLink e={e} className="btn-outline btn-sm">{e.has_file ? <><FileText className="size-4" aria-hidden /> {W.evidence.openFile}</> : <><ExternalLink className="size-4" aria-hidden /> {W.evidence.openLink}</>}</EvidenceLink>
                      {e.is_mine && e.status === 'approved' && publicationAllowed ? (
                        <QuickForm action={setEvidenceVisibility} values={{ id: e.id, is_public: e.is_public ? 'false' : 'true' }} notice={t.common.saved}>
                          <SubmitButton className="btn-ghost btn-sm">{e.is_public ? <Globe className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />} {e.is_public ? W.evidence.makePrivate : W.evidence.publish}</SubmitButton>
                        </QuickForm>
                      ) : e.is_mine && <Badge tone="neutral">{e.is_public ? <Globe className="size-3" aria-hidden /> : <Lock className="size-3" aria-hidden />} {e.is_public ? W.evidence.public : W.evidence.private}</Badge>}
                      {e.is_mine && active && ['reviewed', 'rejected', 'approved'].includes(e.status) && e.id !== back[0]?.id && (
                        <EvidenceDialog {...evidenceForm} previous={e} />
                      )}
                      {e.is_mine && e.status === 'draft' && (
                        <ConfirmForm action={deleteEvidence} values={{ id: e.id }} notice={W.evidence.deleted} title={W.evidence.deleteConfirm} text={fmt(W.evidence.deleteText, { title: e.title })} confirm={t.common.delete}
                          triggerClassName="btn-ghost btn-sm ml-auto text-danger-700" triggerLabel={`${W.evidence.deleteConfirm}: ${e.title}`} trigger={<Trash2 className="size-4" aria-hidden />} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <p className="max-w-3xl text-[13px] text-ink-500">{t.vath.definition} {t.vath.disclaimer}</p>
        </div>
      )}

      {tab === 'tasks' && (
        <section aria-label={W.tasks.title}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-ink-600">{fmt(W.tasks.summary, { done: tasksDone, total: data.tasks.length })}</p>
            {!locked && (active || reviewer) && <TaskDialog challengeId={c.id} team={team} deliverables={data.deliverables} />}
          </div>
          {data.tasks.length === 0 ? <EmptyState icon={<ListTodo className="size-6" />} title={W.tasks.empty} text={W.tasks.emptyText} /> : (
            <div className="grid items-start gap-5 lg:grid-cols-3">
              {(['todo', 'in_progress', 'done'] as const).map((status) => {
                const list = data.tasks.filter((x) => x.status === status);
                return (
                  <section key={status} aria-label={t.status.task[status]}>
                    <h2 className="mb-2.5 flex items-center gap-2 text-base font-bold">
                      {status === 'done' ? <CheckCircle2 className="size-4.5 text-success-600" aria-hidden /> : status === 'in_progress' ? <CircleDot className="size-4.5 text-gold-600" aria-hidden /> : <Circle className="size-4.5 text-ink-400" aria-hidden />}
                      {t.status.task[status]} <span className="font-sans font-normal text-ink-500">{list.length}</span>
                    </h2>
                    <ul className="space-y-3">
                      {list.map((task) => (
                        <li key={task.id} className="card p-4">
                          <p className="font-bold leading-snug text-ink-950">{task.title}</p>
                          {task.description && <p className="mt-1 text-[15px] text-ink-600">{task.description}</p>}
                          <p className="mt-2 text-[13px] text-ink-500">{task.assignee_name ?? W.tasks.unassigned}{task.due_date ? `\u00a0· ${formatDate(locale, task.due_date)}` : ''}</p>
                          {!locked && (active || reviewer) && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              {(status === 'done' ? ['in_progress'] as const : status === 'in_progress' ? ['done'] as const : ['in_progress', 'done'] as const).map((s) => (
                                <QuickForm key={s} action={setTaskStatus} values={{ task_id: task.id, status: s }} notice={W.tasks.saved}>
                                  <SubmitButton className="btn-outline btn-sm">{s === 'done' ? W.tasks.markDone : status === 'done' ? W.tasks.reopen : W.tasks.markProgress}</SubmitButton>
                                </QuickForm>
                              ))}
                              <TaskDialog challengeId={c.id} team={team} deliverables={data.deliverables} task={task} />
                              {(task.created_by === me.profile.id || reviewer) && (
                                <ConfirmForm action={deleteTask} values={{ task_id: task.id }} notice={W.tasks.deleted} title={W.tasks.deleteTitle} text={fmt(W.tasks.deleteText, { title: task.title })} confirm={t.common.delete}
                                  triggerClassName="btn-ghost btn-sm ml-auto text-danger-700" trigger={<Trash2 className="size-4" aria-hidden />} triggerLabel={`${t.common.delete}: ${task.title}`} />
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                      {list.length === 0 && <li className="rounded-[8px] border border-dashed border-ink-300 px-4 py-6 text-center text-sm text-ink-500">{W.tasks.none}</li>}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'validation' && (
        <div className="space-y-6">
          {sp.submitted === '1' && <Alert tone="success">{W.validation.submitted}</Alert>}
          {!reviewer && data.credential && <CredentialNotice credential={data.credential} t={t} />}
          {unsent && <Alert tone="gold">{fmt(W.validation.unsentText, drafts)} <Link href={`/workspace/${c.id}?tab=progress`} className="link ml-1">{W.validation.unsentLink}</Link></Alert>}
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <Card title={W.validation.history} bodyClassName="">
              {myRequests.length === 0 ? <p className="px-5 pb-5 text-ink-500 sm:px-6">{reviewer ? W.validation.emptyReviewer : W.validation.empty}</p> : (
                <ol className="divide-y divide-ink-200 border-t border-ink-200">
                  {myRequests.map((r) => (
                    <li key={r.id} className="px-5 py-4 sm:px-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <StatusBadge status={r.outcome ?? r.status} label={r.outcome ? t.status.outcome[r.outcome] : t.status.request[r.status]} />
                          {reviewer && <span className="font-semibold">{r.student_name}</span>}
                          <span className="text-sm text-ink-500">{formatDateTime(locale, r.created_at)}</span>
                        </div>
                        {reviewer && <Link href={`/validations/${r.id}`} transitionTypes={['navegar']} className={`${r.status === 'pending' ? 'btn-primary' : 'btn-outline'} btn-sm`}>{r.status === 'pending' ? t.validations.review : t.common.view}</Link>}
                      </div>
                      {r.student_note && <p className="mt-2 text-[15px] text-ink-600">“{r.student_note}”</p>}
                      {r.summary_comment && <p className="mt-2 text-[15px] text-ink-800"><span className="font-semibold">{r.completed_by_name}:</span> {r.summary_comment}</p>}
                      {r.credential_code && <p className="mt-2"><Badge tone="dark"><Award className="size-3" aria-hidden /> {fmt(W.validation.credentialIssued, { code: r.credential_code })}</Badge></p>}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
            <Card title={W.validation.assessments}>
              {myAssessments.length === 0 ? <p className="text-ink-500">{t.rubric.notAssessed}</p> : (
                <ul className="space-y-4">
                  {myAssessments.map((a) => (
                    <li key={a.id} className="flex gap-3">
                      <span className={`hex grid h-10 shrink-0 place-items-center font-display font-bold ${a.level >= 3 ? 'bg-gold-400 text-ink-950' : 'bg-ink-200 text-ink-700'}`} aria-hidden>{a.level}</span>
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug">{competencyName(locale, competencyById.get(a.competency_id))}</p>
                        <p className="text-sm text-ink-600">{t.rubric.level} {a.level}&nbsp;· {t.rubric.levels[a.level as 1 | 2 | 3 | 4 | 5].label}</p>
                        {a.comment && <p className="mt-1 text-[15px] text-ink-700">{a.comment}</p>}
                        <p className="mt-0.5 text-[13px] text-ink-500">{a.assessor_name}&nbsp;· {formatDate(locale, a.created_at)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-[13px] text-ink-500">{t.rubric.verifiedRule}</p>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
