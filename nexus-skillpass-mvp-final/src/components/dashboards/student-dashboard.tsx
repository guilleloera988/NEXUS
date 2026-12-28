import Link from 'next/link';
import { ArrowRight, Award, Compass } from 'lucide-react';
import { CompetencyHive, type HiveCell } from '@/components/competency-hive';
import { Card, EmptyState, Figures, HexProgress, NextStep, PageHeader, ProgressBar, Route, StatusBadge } from '@/components/ui/primitives';
import { competencyName, formatDate, formatHours, formatRelative, mexicoToday } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import { suits, whyItSuits } from '@/lib/match';
import { profileReady, studentRoute, studentStep, type StudentStep } from '@/lib/next-step';
import { hoursFrom, startsLater, toCorrect, underWay } from '@/lib/progress';
import type { ApplicationStatus, Match, Me, MyUniversity, ReceivedInterview, SkillPassMe, Workspace } from '@/lib/types';
import { UniversityRequestStatus } from '../university-status';

export interface StudentDashboardData {
  stats: { active_challenges: number; completed_challenges: number; verified_vath: number; pending_vath: number; draft_vath: number; pending_validations: number; verified_competencies: number; credentials: number; open_applications: number };
  assignments: { id: string; status: string; challenge_id: string; title: string; challenge_status: string; end_date: string | null; estimated_vath: number; organization_name: string; tasks_total: number; tasks_done: number; verified_hours: number; pending_hours: number; credential_code: string | null }[];
  applications: { id: string; status: ApplicationStatus; challenge_id: string; created_at: string; match_score: number | null; title: string; organization_name: string; decision_note: string }[];
  recommended: { id: string; title: string; summary: string; duration_weeks: number; modality: string; estimated_vath: number; organization_name: string; match: Match }[];
  progress: Record<'profile' | 'applied' | 'assigned' | 'evidence' | 'hours_verified' | 'competency_verified' | 'credential' | 'public', boolean>;
}

/** The student's honeycomb: what was verified first, then what is only declared. */
export function studentCells(data: Pick<SkillPassMe, 'verified_competencies' | 'declared_skills'>, locale: Locale, limit = 11): HiveCell[] {
  const verified = data.verified_competencies.map((c): HiveCell => ({ key: c.id, label: competencyName(locale, c), level: c.level, state: 'verified' }));
  const known = new Set(verified.map((c) => c.key));
  const declared = data.declared_skills.filter((c) => !known.has(c.id)).map((c): HiveCell => ({ key: c.id, label: competencyName(locale, c), state: 'declared' }));
  return [...verified, ...declared].slice(0, limit);
}

export function StudentDashboard({ me, data, skillpass, membership, t, locale, work = [], interviews = [] }: {
  me: Me; data: StudentDashboardData; skillpass: SkillPassMe; membership: MyUniversity | null; t: Messages; locale: Locale;
  /** The challenges under way as their workspace tells them. */
  work?: Pick<Workspace, 'challenge' | 'evidence'>[];
  /** The interviews that wait for their answer. */
  interviews?: ReceivedInterview[];
}) {
  const S = t.dashboard.student;
  const active = data.assignments.filter(underWay);
  const startsOn = active.length === 1 ? work[0]?.challenge.start_date ?? null : null;
  const back = work.map((w) => ({ challenge: w.challenge, evidence: toCorrect(w.evidence)[0] })).find((x) => x.evidence);
  const unsent = work.find((w) => w.evidence.some((e) => e.is_mine && e.status === 'draft'));
  const unsentEvidence = work.reduce((n, w) => n + w.evidence.filter((e) => e.is_mine && e.status === 'draft').length, 0);
  // The database's own `profile` also asks for a biography, which the forms offer as optional.
  const situation = { progress: { ...data.progress, profile: profileReady(me.profile, skillpass.declared_skills.length) }, stats: data.stats, activeChallenges: active.length,
    startsLater: startsLater(startsOn, mexicoToday()), toCorrect: Boolean(back), unsentEvidence, interviews: interviews.length };
  const step = studentStep(situation);
  const states = studentRoute(situation);
  // With several challenges under way, which one is theirs to choose.
  const workspace = (query: string) => (active.length === 1 ? `/workspace/${active[0].challenge_id}?tab=progress${query}` : '/challenges?scope=participating');
  const hrefs: Record<StudentStep, string> = {
    interview: '/interviews',
    profile: '/profile?edit=1', soon: `/workspace/${active[0]?.challenge_id}`, correct: `/workspace/${back?.challenge.id}?tab=progress&fix=1`,
    submit: Number(data.stats.draft_vath) === 0 && unsent ? `/workspace/${unsent.challenge.id}?tab=progress` : workspace(''), waitingReview: workspace('&new=1'), log: workspace('&new=1'),
    waitingSelection: '/challenges', apply: '/challenges', publish: '/my-skillpass?tab=privacy', share: '/my-skillpass',
  };
  const hours = plural(t.counts.hours, formatHours(locale, step === 'submit' ? data.stats.draft_vath : data.stats.pending_vath));
  // The first challenge is easier to choose by its name.
  const best = step === 'apply' ? data.recommended.find((c) => suits(c.match)) : undefined;
  const next = best ? t.match.next : S.next[step];
  const cells = studentCells(skillpass, locale, 7);

  return (
    <>
      <PageHeader title={fmt(t.dashboard.hello, { name: me.profile.full_name.split(' ')[0] })} />
      <UniversityRequestStatus membership={membership} t={t} className="mb-5" />

      <NextStep label={S.next.label} title={fmt(step === 'interview' && interviews.length > 1 ? S.next.interview.many : next.title, { n: interviews.length, organization: interviews[0]?.organization.name ?? '', date: formatDate(locale, startsOn), supervisor: back?.challenge.supervisor?.full_name ?? t.roles.supervisor, challenge: best?.title ?? '' })}
        text={fmt(step === 'interview' && interviews.length > 1 ? S.next.interview.textMany : step === 'submit' && Number(data.stats.draft_vath) === 0 ? S.next.submit.onlyEvidence : step === 'waitingReview' && Number(data.stats.pending_vath) === 0 ? S.next.waitingReview.onlyEvidence : next.text, {
          hours, organization: best?.organization_name ?? '', have: best ? whyItSuits(t, best.match) : '', challenge: active[0]?.title ?? '', from: formatDate(locale, hoursFrom(startsOn)), comment: back?.evidence?.review_comment ?? '', evidence: plural(t.counts.evidence, unsentEvidence),
          position: interviews[0] ? fmt(t.interview.list.forWhat, { kind: t.interview.kinds[interviews[0].kind], position: interviews[0].position }) : '',
        })}
        action={<>
          <Link href={best ? `/challenges/${best.id}` : hrefs[step]} transitionTypes={['navegar']} className="btn-primary btn-lg">{next.action} <ArrowRight className="size-5" aria-hidden /></Link>
          {step === 'submit' && <Link href={workspace('&new=1')} transitionTypes={['navegar']} className="btn-outline btn-linea btn-lg">{S.next.log.action}</Link>}
        </>}
        aside={<div className="w-full lg:w-80"><Route dark label={S.route.label} steps={S.route.steps.map((label, i) => ({ label, state: states[i] }))} /></div>} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_30rem]">
        <div className="space-y-6">
          {/* Somebody with applications or challenges to choose from does not need an empty box first. */}
          {(data.assignments.length > 0 || (data.applications.length === 0 && data.recommended.length === 0)) && <Card title={S.myChallenges} action={data.assignments.length > 0 ? <Link href="/challenges?scope=participating" className="trazo">{t.common.viewAll}</Link> : undefined}>
            {data.assignments.length === 0 ? (
              <EmptyState icon={<Compass className="size-6" />} title={S.noChallenges} text={S.noChallengesText} />
            ) : (
              <ul className="-mx-5 -mb-3 divide-y divide-ink-200 sm:-mx-6 sm:-mb-4">
                {data.assignments.map((a) => (
                  <li key={a.id}>
                    <Link href={`/workspace/${a.challenge_id}`} transitionTypes={['navegar']} className="block px-5 py-4 transition hover:bg-gold-50 sm:px-6">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-display text-[17px] font-bold leading-snug text-ink-950">{a.title}</p>
                        <StatusBadge status={a.status === 'completed' ? 'completed' : a.challenge_status} label={a.status === 'completed' ? t.status.assignment.completed : t.status.challenge[a.challenge_status as keyof typeof t.status.challenge]} />
                      </div>
                      <p className="mt-0.5 text-sm text-ink-500">{a.organization_name}{a.end_date ? `\u00a0· ${t.common.until} ${formatDate(locale, a.end_date)}` : ''}</p>
                      {a.status !== 'completed' && a.tasks_total > 0 && <div className="mt-3"><ProgressBar value={a.tasks_done} max={a.tasks_total} label={t.workspace.progress} /></div>}
                      <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm text-ink-600">
                        <span>{fmt(S.verifiedHoursIn, { hours: plural(t.counts.hours, formatHours(locale, a.verified_hours)) })}{a.pending_hours > 0 ? `\u00a0· ${fmt(S.pendingHours, { hours: formatHours(locale, a.pending_hours) })}` : ''}</span>
                        {a.status !== 'completed' && a.tasks_total > 0 && <span>{fmt(S.tasks, { done: a.tasks_done, total: a.tasks_total })}</span>}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>}

          {data.applications.length > 0 && (
            <Card title={S.applications}>
              <ul className="space-y-3">
                {data.applications.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3">
                    <Link href={`/challenges/${a.challenge_id}`} transitionTypes={['navegar']} className="min-w-0 hover:underline">
                      <p className="font-semibold text-ink-900">{a.title}</p>
                      <p className="text-sm text-ink-500">{a.organization_name}&nbsp;· {formatRelative(locale, a.created_at)}</p>
                    </Link>
                    <StatusBadge status={a.status} label={t.status.application[a.status]} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {data.recommended.length > 0 && (
            <Card title={S.recommended} action={<Link href="/challenges" className="trazo">{t.common.viewAll}</Link>}>
              <ul className="-mx-5 -mb-3 divide-y divide-ink-200 sm:-mx-6 sm:-mb-4">
                {data.recommended.slice(0, 3).map((c) => (
                  <li key={c.id}>
                    <Link href={`/challenges/${c.id}`} transitionTypes={['navegar']} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-gold-50 sm:px-6">
                      <span title={t.challenges.compatibility}><HexProgress value={c.match.score} label={c.match.score} size={54} /></span>
                      <span className="min-w-0">
                        <span className="block font-bold leading-snug text-ink-950">{c.title}</span>
                        <span className="block text-sm text-ink-500">{c.organization_name}&nbsp;· {plural(t.counts.weeks, c.duration_weeks)}&nbsp;· {t.enums.modality[c.modality as keyof typeof t.enums.modality]}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <section aria-labelledby="hive-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="hive-title" className="text-lg font-bold">{S.hiveTitle}</h2>
            <Link href="/my-skillpass" transitionTypes={['navegar']} className="trazo">{S.openSkillpass}</Link>
          </div>
          <p className="mb-4 mt-1 text-sm text-ink-600">{S.hiveText}</p>
          <CompetencyHive cells={cells} label={t.skillpass.hiveLabel} levelLabel={t.rubric.level} className="!mb-14" />
          {(Number(data.stats.verified_vath) > 0 || data.stats.verified_competencies > 0 || data.stats.credentials > 0) && <Figures className="mt-6" items={[
            { label: S.verifiedVath, value: formatHours(locale, data.stats.verified_vath), accent: true },
            { label: plural(t.nouns.competencies, data.stats.verified_competencies), value: data.stats.verified_competencies },
            { label: plural(t.nouns.credentials, data.stats.credentials), value: data.stats.credentials, href: '/my-skillpass' },
          ]} />}
          {data.stats.credentials === 0 && <p className="mt-3 flex items-center gap-2 text-sm text-ink-500"><Award className="size-4 shrink-0 text-gold-600" aria-hidden /> {S.firstCredential}</p>}
        </section>
      </div>
    </>
  );
}
