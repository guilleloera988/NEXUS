import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Building2, Plus } from 'lucide-react';
import { Avatar, Card, EmptyState, Figures, NextStep, PageHeader, ProgressBar, StatusBadge } from '@/components/ui/primitives';
import { DOT, firstName, formatDate, formatHours } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import { interviewsToDo } from '@/lib/interviews';
import { companyStep, type CompanyStep } from '@/lib/next-step';
import type { AskedInterview, ChallengeStatus } from '@/lib/types';

export interface CompanyDashboardData {
  organization: { id: string; name: string; verification_status: string; industry: string; location: string } | null;
  can_manage: boolean;
  stats: Record<'challenges' | 'active' | 'open' | 'completed' | 'participants' | 'pending_applications' | 'pending_validations' | 'evidence_pending' | 'credentials' | 'verified_vath', number>;
  challenges: { id: string; title: string; status: ChallengeStatus; end_date: string | null; max_participants: number; estimated_vath: number; participants: number; pending_applications: number; pending_validations: number; verified_hours: number; tasks_total: number; tasks_done: number }[];
  pending_validations: { id: string; created_at: string; challenge_title: string; student_name: string; hours: number; evidence_count: number }[];
  recent_applications: { id: string; created_at: string; status: string; match_score: number | null; challenge_id: string; challenge_title: string; student_name: string; career: string }[];
  observed_talent: { code: string; issued_at: string; student_id: string; full_name: string; career: string; verified_hours: number; challenge_title: string; competencies: number }[];
}

/** `untold`: challenges that just finished and nobody has said how they went; `interviews`: the ones the company asked for. */
export function CompanyDashboard({ data, untold = [], interviews = [], t, locale, guide }: {
  data: CompanyDashboardData; untold?: { id: string; title: string }[]; interviews?: AskedInterview[]; t: Messages; locale: Locale; guide?: ReactNode;
}) {
  const C = t.dashboard.company;
  if (!data.organization) {
    return (
      <>
        <PageHeader title={t.nav.dashboard} />
        <EmptyState icon={<Building2 className="size-6" />} title={C.noOrg} action={<Link href="/organization" className="btn-primary btn-sm">{t.nav.organization}</Link>} />
      </>
    );
  }
  const org = data.organization;
  const waiting = data.pending_validations;
  const candidates = data.recent_applications.filter((a) => ['submitted', 'shortlisted'].includes(a.status));
  const draft = data.challenges.find((c) => c.status === 'draft');
  const published = data.challenges.some((c) => c.status !== 'draft');
  // With hours already confirmed the work began, whatever the call says.
  const staffed = data.challenges.find((c) => ['published', 'recruiting'].includes(c.status) && c.participants > 0 && Number(c.verified_hours) === 0);
  // Everybody accepted has their credential and the challenge is still open (the list tells the last six).
  const finished = data.challenges.find((c) => ['active', 'under_review'].includes(c.status) && c.participants > 0 && data.observed_talent.filter((x) => x.challenge_title === c.title).length >= c.participants);
  const asked = interviewsToDo(interviews);
  const step = companyStep({ verified: org.verification_status === 'verified', canManage: data.can_manage, validations: data.stats.pending_validations, candidates: data.stats.pending_applications,
    challenges: data.stats.challenges, staffed: staffed ? 1 : 0, finished: finished ? 1 : 0, untold: untold.length, drafts: draft ? 1 : 0,
    interviews: { waiting: asked.waiting.length, write: asked.write.length, tell: asked.tell.length } });
  const next = C.next[step];
  const beside = waiting.length + candidates.length + data.observed_talent.length > 0;
  const hrefs: Partial<Record<CompanyStep, string>> = {
    review: waiting.length === 1 ? `/validations/${waiting[0].id}` : '/validations',
    candidates: candidates[0] ? `/challenges/${candidates[0].challenge_id}?tab=candidates` : '/challenges?scope=mine',
    start: `/challenges/${staffed?.id}`, finish: `/challenges/${finished?.id}?finish=1`, tell: `/challenges/${untold[0]?.id}#resultado`, draft: `/challenges/${draft?.id}`, pendingDraft: `/challenges/${draft?.id}`,
    first: '/challenges/new', quiet: '/challenges/new', pending: '/challenges/new', pendingInterview: '/interviews', interview: '/interviews', interviewResult: '/interviews',
  };
  const href = hrefs[step];
  const challenge = (step === 'start' ? staffed : step === 'finish' ? finished : step === 'tell' ? untold[0] : draft)?.title ?? '';
  const interviewee = (step === 'pendingInterview' ? asked.waiting : step === 'interview' ? asked.write : step === 'interviewResult' ? asked.tell : [])[0];
  const person = interviewee ? firstName(interviewee.student.name) : step === 'review' ? waiting[0]?.student_name : candidates[0]?.student_name;
  const n = step === 'review' ? data.stats.pending_validations : step === 'interview' ? asked.write.length : data.stats.pending_applications;
  const several = n > 1;
  return (
    <>
      <PageHeader title={org.name}
        actions={data.can_manage && !['first', 'quiet', 'pending'].includes(step) ? <Link href="/challenges/new" transitionTypes={['navegar']} className="btn-outline"><Plus className="size-4" aria-hidden /> {C.createChallenge}</Link> : undefined} />

      <NextStep label={C.next.label} title={fmt(several && 'many' in next ? next.many : next.title, { name: person ?? '', challenge, n })}
        text={fmt(next.text, { name: person ?? '', challenge, n: staffed?.participants ?? 0, max: staffed?.max_participants ?? 0 })}
        action={href && 'action' in next ? <Link href={href} transitionTypes={['navegar']} className="btn-primary btn-lg">{next.action} <ArrowRight className="size-5" aria-hidden /></Link> : undefined} />
      {guide && !published && <div className="mt-6">{guide}</div>}

      {/* Four zeros say nothing: the figures come with the first challenge that is published. */}
      {published && <Figures className="mt-6" items={[
        { label: plural(t.nouns.activeChallenges, data.stats.active), value: data.stats.active, hint: data.stats.open > 0 ? fmt(C.openHint, { n: data.stats.open }) : undefined, href: '/challenges?scope=mine' },
        { label: plural(t.nouns.participants, data.stats.participants), value: data.stats.participants },
        { label: C.verifiedVath, value: formatHours(locale, data.stats.verified_vath), accent: true },
        { label: plural(t.nouns.credentialsIssued, data.stats.credentials), value: data.stats.credentials },
      ]} />}

      {asked.open.length > 0 && (
        <Card title={C.interviews} className="mt-6" action={<Link href="/interviews" className="trazo">{t.common.viewAll}</Link>}>
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
            {asked.open.slice(0, 3).map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <Avatar name={i.student.name} />
                <div className="min-w-0 flex-1"><p className="font-semibold leading-snug">{i.student.name}</p><p className="text-sm text-ink-500">{i.position}{DOT}{t.interview.status[i.status].toLowerCase()}</p></div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.challenges.length > 0 && (
        <div className={`mt-6 grid items-start gap-6 ${beside ? 'lg:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}>
          <Card title={C.myChallenges} action={<Link href="/challenges?scope=mine" className="trazo">{t.common.viewAll}</Link>} bodyClassName="">
            <ul className="divide-y divide-ink-200 border-t border-ink-200">
              {data.challenges.map((c) => {
                const open = !['completed', 'archived'].includes(c.status);
                return (
                  <li key={c.id}>
                    <Link href={`/challenges/${c.id}`} transitionTypes={['navegar']} className="block px-5 py-4 transition hover:bg-gold-50 sm:px-6">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-display text-[17px] font-bold leading-snug text-ink-950">{c.title}</p>
                        <StatusBadge status={c.status} label={t.status.challenge[c.status]} />
                      </div>
                      <p className="mt-0.5 text-sm text-ink-500">
                        {[fmt(C.placesTaken, { n: c.participants, max: c.max_participants }), c.verified_hours > 0 ? fmt(t.dashboard.student.verifiedHoursIn, { hours: plural(t.counts.hours, formatHours(locale, c.verified_hours)) }) : null, c.end_date ? `${t.common.until} ${formatDate(locale, c.end_date)}` : null].filter(Boolean).join(DOT)}
                      </p>
                      {open && c.tasks_total > 0 && <div className="mt-3"><ProgressBar value={c.tasks_done} max={c.tasks_total} label={t.workspace.progress} /></div>}
                      {(c.pending_applications > 0 || c.pending_validations > 0) && (
                        <p className="mt-2 text-sm font-bold text-gold-700">
                          {[c.pending_validations > 0 && plural(t.counts.validationsPending, c.pending_validations), c.pending_applications > 0 && plural(t.counts.candidatesToReview, c.pending_applications)].filter(Boolean).join(DOT)}
                        </p>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>

          {beside && <div className="space-y-6">
            {(waiting.length > 0 || candidates.length > 0) && (
              <Card title={C.waitingTitle}>
                <ul className="space-y-4">
                  {waiting.map((v) => (
                    <li key={v.id} className="flex items-center gap-3">
                      <Avatar name={v.student_name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{v.student_name}</p>
                        <p className="text-sm text-ink-500">{Number(v.hours) > 0 ? fmt(C.sentHours, { hours: plural(t.counts.hours, formatHours(locale, v.hours)), evidence: plural(t.counts.evidence, v.evidence_count) }) : fmt(C.sentEvidence, { evidence: plural(t.counts.evidence, v.evidence_count) })}</p>
                      </div>
                      <Link href={`/validations/${v.id}`} transitionTypes={['navegar']} className="btn-outline btn-sm" aria-label={`${t.validations.review}: ${v.student_name}`}>{t.validations.review}</Link>
                    </li>
                  ))}
                  {candidates.map((a) => (
                    <li key={a.id} className="flex items-center gap-3">
                      <Avatar name={a.student_name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{a.student_name}</p>
                        <p className="text-sm text-ink-500">{fmt(C.appliedTo, { challenge: a.challenge_title })}</p>
                      </div>
                      <Link href={`/challenges/${a.challenge_id}?tab=candidates`} transitionTypes={['navegar']} className="btn-outline btn-sm" aria-label={`${t.common.view}: ${a.student_name}`}>{t.common.view}</Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {data.observed_talent.length > 0 && (
              <Card title={C.observedTalent} action={<Link href="/talent" className="trazo">{C.exploreTalent}</Link>}>
                <ul className="space-y-4">
                  {data.observed_talent.map((s) => (
                    <li key={s.code} className="flex items-center gap-3">
                      <Avatar name={s.full_name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{s.full_name}</p>
                        <p className="text-sm text-ink-500">{s.challenge_title}</p>
                      </div>
                      <span className="figure text-lg text-gold-700">{formatHours(locale, s.verified_hours)} h</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>}
        </div>
      )}
    </>
  );
}
