import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Clock, Lock, MapPin, Pencil, Scale, Shield, UserRoundCheck, Users, Wallet } from 'lucide-react';
import { ApplyPanel, CandidateCard, EndAssignmentDialog, MatchBreakdown, StatusControl, WithdrawButton } from '@/components/challenge-panels';
import { WhatsAppLink } from '@/components/ui/interactive';
import { Alert, Avatar, Card, EmptyState, HexProgress, LinkTabs, StatusBadge } from '@/components/ui/primitives';
import { missingForPublish } from '@/lib/challenge-readiness';
import { DOT, competencyName, formatDate, formatDateTime, formatHours, formatPeriod, mexicoToday } from '@/lib/format';
import { hoursFrom, startsLater } from '@/lib/progress';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { publicUrl } from '@/lib/server/urls';
import type { ChallengeDetail } from '@/lib/types';

export async function generateMetadata({ params }: PageProps<'/challenges/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const data = /^[0-9a-f-]{36}$/i.test(id) ? await read<ChallengeDetail | null>('sp_challenge', { id }).catch(() => null) : null;
  return { title: data?.challenge.title ?? 'SkillPass' };
}

export default async function ChallengePage({ params, searchParams }: PageProps<'/challenges/[id]'>) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireMe();
  const data = await read<ChallengeDetail | null>('sp_challenge', { id });
  if (!data) notFound();
  const { t, locale } = await getMessages();
  const D = t.challenges.detail;
  const c = data.challenge;
  // Set by saveChallenge when «Publicar» saved the draft but could not publish it.
  const errors = t.errors as Record<string, string>;
  const publishErrorKey = typeof sp.publish_error === 'string' && Object.hasOwn(errors, sp.publish_error) ? sp.publish_error : null;
  const fields: Record<string, string> = { ...t.fields, ...t.challenges.needs };
  const publishField = typeof sp.publish_field === 'string' && Object.hasOwn(fields, sp.publish_field) ? fields[sp.publish_field] : undefined;
  const publishError = publishErrorKey
    ? fmt((!publishField && errors[`${publishErrorKey}_any`]) || errors[publishErrorKey], { field: publishField ?? '' })
    : null;
  const isStudent = me.profile.role === 'student';
  const assigned = data.my_assignment && data.my_assignment.status !== 'withdrawn';
  const tabKeys = data.can_review ? (['overview', 'candidates', 'team', 'history'] as const).filter((k) => k !== 'history' || data.can_manage) : (['overview'] as const);
  const tab = (tabKeys as readonly string[]).includes(String(sp.tab)) ? String(sp.tab) : 'overview';
  const pendingCandidates = data.applications.filter((a) => a.status === 'submitted' || a.status === 'shortlisted').length;

  const places = fmt(t.challenges.places, { n: data.counts?.participants ?? 0, max: c.max_participants });
  const facts = [
    { icon: CalendarDays, label: D.dates, value: c.start_date ? formatPeriod(locale, c.start_date, c.end_date) : t.common.notSet },
    { icon: Clock, label: t.challenges.duration, value: `${plural(t.counts.weeks, c.duration_weeks)}\u00a0· ${formatHours(locale, c.estimated_vath)} ${t.challenges.estimated}` },
    { icon: MapPin, label: t.challenges.modality, value: [t.enums.modality[c.modality], c.location].filter(Boolean).join(DOT) },
    { icon: Users, label: t.challenges.participants, value: places },
    { icon: UserRoundCheck, label: D.supervisor, value: c.supervisor?.full_name ?? t.common.notSet },
  ];
  const terms = [
    { icon: Wallet, label: D.compensation, value: t.enums.compensation[c.compensation_type], detail: c.compensation_details },
    { icon: Scale, label: D.ip, value: t.enums.ipPolicy[c.ip_policy], detail: c.ip_details },
    { icon: Lock, label: D.confidentiality, value: t.enums.confidentiality[c.confidentiality], detail: '' },
    { icon: Shield, label: D.publication, value: t.enums.publicationPolicy[c.publication_policy], detail: '' },
  ];
  const canApply = isStudent && !assigned && c.status === 'recruiting' && (!data.my_application || data.my_application.status === 'withdrawn');
  const fit = data.match ? (data.match.score >= 75 ? D.fitHigh : data.match.score >= 50 ? D.fitMedium : D.fitLow) : '';

  return (
    <>
      <Link href={isStudent || me.profile.role === 'university' ? '/challenges' : '/challenges?scope=mine'} transitionTypes={['navegar']} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950">
        <ArrowLeft className="size-4" aria-hidden /> {t.nav.challenges}
      </Link>
      <header className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[15px] text-ink-600">
            <StatusBadge status={c.status} label={t.status.challenge[c.status]} />
            <span className="inline-flex items-center gap-1">{c.organization?.name}{c.organization?.verification_status === 'verified' && <BadgeCheck className="size-4.5 text-gold-600" aria-label={t.challenges.verifiedOrg} />}</span>
          </p>
          <h1 className="max-w-4xl text-[1.75rem] font-extrabold leading-tight sm:text-[2.5rem]">{c.title}</h1>
          {c.summary && <p className="mt-2 max-w-3xl text-lg text-ink-700">{c.summary}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {canApply && <a href="#postularme" className="btn-primary btn-lg lg:hidden">{D.apply}</a>}
          {(assigned || (data.can_review && (data.counts?.participants ?? 0) > 0)) && <Link href={`/workspace/${c.id}`} transitionTypes={['navegar']} className={assigned ? 'btn-primary' : 'btn-dark'}>{t.challenges.openWorkspace} <ArrowRight className="size-4" aria-hidden /></Link>}
          {data.can_manage && !['completed', 'archived'].includes(c.status) && <Link href={`/challenges/${c.id}/edit`} transitionTypes={['navegar']} className="btn-outline"><Pencil className="size-4" aria-hidden /> {t.common.edit}</Link>}
        </div>
      </header>

      {tabKeys.length > 1 && (
        <LinkTabs label={c.title} active={tab} tabs={tabKeys.map((k) => ({
          key: k, href: `/challenges/${c.id}?tab=${k}`, label: D.tabs[k],
          count: k === 'candidates' ? pendingCandidates : k === 'team' ? data.participants.length : undefined,
        }))} />
      )}

      {tab === 'overview' && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-9">
            <section className="space-y-6">
              {([[D.problem, c.problem], [D.objective, c.objective], [D.about, c.description]] as const).filter(([, text]) => text).map(([title, text]) => (
                <div key={title}><h2 className="text-xl font-bold">{title}</h2><p className="mt-1.5 max-w-3xl whitespace-pre-line text-ink-800">{text}</p></div>
              ))}
            </section>
            {data.deliverables.length > 0 && (
              <section>
                <h2 className="mb-4 text-xl font-bold">{D.deliverables}</h2>
                <ol>
                  {data.deliverables.map((d, i) => (
                    <li key={d.id} className="relative flex gap-4 pb-5 last:pb-0">
                      {i < data.deliverables.length - 1 && <span aria-hidden className="absolute left-[1.05rem] top-9 h-[calc(100%-2rem)] w-0.5 bg-gold-400" />}
                      <span aria-hidden className="hex relative grid h-10 shrink-0 place-items-center bg-ink-950 font-display text-sm font-bold text-gold-400">{i + 1}</span>
                      <div><p className="font-bold">{d.title}</p>{d.description && <p className="text-ink-700">{d.description}</p>}{d.due_date && <p className="mt-0.5 text-sm text-ink-500">{formatDate(locale, d.due_date)}</p>}</div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {data.competencies.length > 0 && !data.match && (
              <section>
                <h2 className="mb-3 text-xl font-bold">{D.competencies}</h2>
                <ul className="flex flex-wrap gap-2">
                  {data.competencies.map((k) => (
                    <li key={k.id} className="rounded-[4px] border border-ink-200 bg-white px-3 py-2 text-[15px]"><span className="font-semibold">{competencyName(locale, k)}</span> <span className="text-ink-500">· {t.rubric.levels[(k.required_level ?? 3) as 1 | 2 | 3 | 4 | 5].label}</span></li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2 className="mb-4 text-xl font-bold">{D.terms}</h2>
              <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {terms.map((term) => (
                  <li key={term.label} className="flex gap-3">
                    <term.icon className="mt-0.5 size-5 shrink-0 text-gold-600" aria-hidden />
                    <div><p className="text-sm text-ink-500">{term.label}</p><p className="font-semibold leading-snug text-ink-950">{term.value}</p>{term.detail && <p className="mt-0.5 text-[15px] text-ink-700">{term.detail}</p>}</div>
                  </li>
                ))}
              </ul>
              {c.conditions && <p className="mt-5 max-w-3xl whitespace-pre-line border-t border-ink-200 pt-4 text-ink-800">{c.conditions}</p>}
            </section>
          </div>

          <div className="space-y-5 lg:sticky lg:top-6">
            {data.can_manage && (
              <Card title={t.challenges.lifecycle}>
                {publishError && c.status === 'draft' && <Alert tone="danger" className="mb-3">{t.challenges.publishRefused} {publishError}</Alert>}
                <StatusControl challengeId={c.id} status={c.status}
                  later={startsLater(c.start_date, mexicoToday()) ? { date: formatDate(locale, c.start_date), from: formatDate(locale, hoursFrom(c.start_date)) } : undefined}
                  missing={missingForPublish(c, { competencies: data.competencies.length, deliverables: data.deliverables.length })} />
              </Card>
            )}
            {isStudent && data.match && !assigned && (
              <Card>
                <div className="mb-4 flex items-center gap-4"><HexProgress value={data.match.score} label={data.match.score} size={74} /><div><p className="font-display text-lg font-bold leading-snug">{fit}</p><p className="text-sm text-ink-500">{D.fitOutOf}</p></div></div>
                <MatchBreakdown match={data.match} />
              </Card>
            )}
            {isStudent && !assigned && (
              <Card id="postularme" title={data.my_application && data.my_application.status !== 'withdrawn' ? D.yourApplication : D.applyTitle} className="scroll-mt-20">
                {data.my_application && data.my_application.status !== 'withdrawn' ? (
                  <div className="space-y-2.5">
                    <StatusBadge status={data.my_application.status} label={t.status.application[data.my_application.status]} />
                    <p className="whitespace-pre-line text-ink-800">{data.my_application.motivation}</p>
                    {data.my_application.decision_note && <p className="border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700">{data.my_application.decision_note}</p>}
                    {['submitted', 'shortlisted'].includes(data.my_application.status) && <WithdrawButton applicationId={data.my_application.id} />}
                  </div>
                ) : (
                  <ApplyPanel challengeId={c.id} canApply={c.status === 'recruiting'} onboarding={me.profile.onboarding_completed} />
                )}
              </Card>
            )}
            <Card title={t.common.details}>
              <dl className="space-y-4">
                {facts.map((f) => (
                  <div key={f.label} className="relative pl-8"><dt className="text-sm text-ink-500"><f.icon className="absolute left-0 top-0.5 size-5 text-gold-600" aria-hidden />{f.label}</dt><dd className="font-semibold leading-snug">{f.value}</dd></div>
                ))}
              </dl>
            </Card>
            {(isStudent || data.can_review) && <WhatsAppLink text={fmt(D.shareText, { title: c.title, url: await publicUrl(`/challenges/${c.id}`) })} label={D.share} className="btn-outline w-full" />}
          </div>
        </div>
      )}

      {tab === 'candidates' && (
        data.applications.length === 0 ? <EmptyState icon={<Users className="size-6" />} title={D.candidatesEmpty} text={D.candidatesEmptyText} /> : (
          <div className="grid gap-4 lg:grid-cols-2">
            {data.applications.map((a) => <CandidateCard key={a.id} app={a} canDecide={data.can_manage} />)}
          </div>
        )
      )}

      {tab === 'team' && (
        <Card title={D.team}>
          {data.participants.length === 0 ? <p className="text-ink-600">{D.participantsEmpty}</p> : (
            <ul className="divide-y divide-ink-200">
              {data.participants.map((p) => (
                <li key={p.assignment_id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <Avatar name={p.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/talent/${p.student_id}`} className="font-semibold hover:underline">{p.full_name}</Link>
                    <p className="text-sm text-ink-600">{[p.career, p.team_role].filter(Boolean).join(DOT)}</p>
                  </div>
                  <StatusBadge status={p.status} label={t.status.assignment[p.status as keyof typeof t.status.assignment]} />
                  {data.can_manage && p.status === 'active' && <EndAssignmentDialog assignmentId={p.assignment_id} label={D.remove} />}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'history' && (
        <Card title={D.tabs.history}>
          {data.decision_history.length === 0 ? <p className="text-ink-600">{D.historyEmpty}</p> : (
            <ol className="space-y-3">
              {data.decision_history.map((h, i) => {
                const template = (t.challenges.history as Record<string, string>)[h.action] ?? h.action;
                const from = String(h.before.status ?? '');
                const to = String(h.after.status ?? '');
                const label = (s: string) => (t.status.application as Record<string, string>)[s] ?? (t.status.challenge as Record<string, string>)[s] ?? s;
                return (
                  <li key={i} className="flex gap-3">
                    <span className="hex mt-1.5 h-3 shrink-0 bg-gold-400" aria-hidden />
                    <div>
                      <p className="text-ink-800">{fmt(template, { actor: h.actor_name ?? '—', subject: h.subject_name ?? '—', from: label(from), to: label(to) })}</p>
                      {typeof h.after.note === 'string' && h.after.note && <p className="text-sm text-ink-600">“{h.after.note}”</p>}
                      <p className="text-sm text-ink-600">{formatDateTime(locale, h.created_at)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      )}
    </>
  );
}
