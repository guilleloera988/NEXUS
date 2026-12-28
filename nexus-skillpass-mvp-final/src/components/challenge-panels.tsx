'use client';

import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { BadgeCheck, BellRing, ChevronDown, Circle, CircleDot, Send } from 'lucide-react';
import { applyToChallenge, decideApplication, endAssignment, setChallengeStatus, withdrawApplication } from '@/actions/challenges';
import { CHALLENGE_TRANSITIONS } from '@/lib/constants';
import { DOT, competencyName, formatRelative } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { opensChallenge, type PublishRequirement } from '@/lib/challenge-readiness';
import type { CandidateApplication, ChallengeReach, ChallengeStatus, Match } from '@/lib/types';
import { ActionForm, Field, SubmitButton } from './ui/form';
import { Dialog } from './ui/interactive';
import { Avatar, HexProgress, StatusBadge } from './ui/primitives';
import { ConfirmForm } from './ui/quick-form';

/** Compatibility, in words first: what one has, what one says one has and what is missing. The points, for whoever wants them. */
export function MatchBreakdown({ match }: { match: Match }) {
  const { t, locale } = useI18n();
  const D = t.challenges.detail;
  const parts = [
    { label: D.skillsPts, value: match.skills, max: 60 },
    { label: D.interestsPts, value: match.interests, max: 15 },
    { label: D.careerPts, value: match.career, max: 10 },
    { label: D.availabilityPts, value: match.availability, max: 15 },
  ];
  const order = { verified: 0, declared: 1, missing: 2 } as const;
  const look = { verified: [BadgeCheck, 'text-success-600'], declared: [CircleDot, 'text-gold-600'], missing: [Circle, 'text-ink-400'] } as const;
  return (
    <div>
      <ul className="space-y-2">
        {[...match.competencies].sort((a, b) => order[a.source] - order[b.source]).map((c) => {
          const [Icon, color] = look[c.source];
          return (
            <li key={c.competency_id} className="flex items-start gap-2.5 text-[15px] leading-snug">
              <Icon className={`mt-0.5 size-4.5 shrink-0 ${color}`} aria-hidden />
              <span>{competencyName(locale, c)} <span className="text-ink-500">· {D.source[c.source]}</span></span>
            </li>
          );
        })}
      </ul>
      <details className="group mt-3">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-ink-600 [&::-webkit-details-marker]:hidden">{D.matchHow} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
        <dl className="space-y-1.5 text-sm">
          {parts.map((p) => <div key={p.label} className="flex justify-between"><dt className="text-ink-600">{p.label}</dt><dd className="font-semibold tabular-nums">{p.value} / {p.max}</dd></div>)}
        </dl>
        <p className="mt-2 text-[13px] text-ink-500">{D.matchRules} {fmt(D.weekly, { hours: match.weekly_hours })}</p>
      </details>
    </div>
  );
}

export function ApplyPanel({ challengeId, canApply, onboarding }: { challengeId: string; canApply: boolean; onboarding: boolean }) {
  const { t } = useI18n();
  const D = t.challenges.detail;
  if (!onboarding) return <Link href="/onboarding" className="btn-primary w-full">{D.completeProfile}</Link>;
  if (!canApply) return <p className="text-ink-600">{D.notRecruiting}</p>;
  return (
    <ActionForm action={applyToChallenge} className="space-y-3" notice={D.applicationSent}>
      <input type="hidden" name="challenge_id" value={challengeId} />
      <Field as="textarea" label={D.motivation} name="motivation" required help={D.motivationHelp} minLength={20} maxLength={2000} rows={4} />
      <Field label={D.availabilityNote} name="availability_note" maxLength={400} />
      <SubmitButton className="btn-primary w-full" pendingLabel={t.common.saving}><Send className="size-4" aria-hidden /> {D.sendApplication}</SubmitButton>
    </ActionForm>
  );
}

export function WithdrawButton({ applicationId }: { applicationId: string }) {
  const { t } = useI18n();
  const D = t.challenges.detail;
  return <ConfirmForm action={withdrawApplication} values={{ application_id: applicationId }} notice={D.withdrawn} trigger={D.withdraw} title={D.withdraw} text={D.withdrawText} confirm={D.withdraw} />;
}

/** Items a challenge still needs before it can open (see src/lib/challenge-readiness.ts). */
export function PublishChecklist({ missing, title, id }: { missing: readonly PublishRequirement[]; title: string; id?: string }) {
  const { t } = useI18n();
  if (missing.length === 0) return null;
  return (
    <div id={id} className="mt-3 rounded-[4px] border border-gold-400 bg-gold-50 px-4 py-3 text-[15px] text-ink-800" role="note">
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {missing.map((key) => <li key={key} className="first-letter:uppercase">{t.challenges.needs[key]}</li>)}
      </ul>
    </div>
  );
}

/** How many students heard of the call the day it opened. Never who: they are nobody's candidates until they apply. */
export function ReachNote({ reach, shared }: { reach: ChallengeReach; shared: boolean }) {
  const { t } = useI18n();
  const R = t.match.company;
  return (
    <p className="mt-3 flex items-start gap-2.5 rounded-[4px] bg-gold-50 px-3.5 py-3 text-[15px] leading-snug text-ink-800">
      <BellRing className="mt-0.5 size-4.5 shrink-0 text-gold-700" aria-hidden />
      <span>{reach.told === 0 ? (shared ? R.nobodyShare : R.nobody) : <>{plural(R.told, reach.told)}{reach.applied > 0 && <> <strong>{plural(R.applied, reach.applied)}</strong></>}</>}</span>
    </p>
  );
}

export function StatusControl({ challengeId, status, missing = [], later, finish, reach }: {
  challengeId: string; status: ChallengeStatus; missing?: readonly PublishRequirement[];
  /** The dates of a challenge planned for later, already written: nobody can log hours before `from`. */
  later?: { date: string; from: string };
  /** The way to finish it, which asks before: it takes the place of the plain button. */
  finish?: ReactNode;
  /** What came of telling the students it suits, while the call is open. */
  reach?: ReactNode;
}) {
  const { t } = useI18n();
  const checklistId = useId();
  const options = CHALLENGE_TRANSITIONS[status].filter((next) => !(finish && next === 'completed'));
  // Opening a challenge (draft -> published, any move into recruiting) needs every publish item; the
  // database enforces the same rule (sp_set_challenge_status).
  const blocked = (next: ChallengeStatus) => missing.length > 0 && opensChallenge(status, next);
  const anyBlocked = options.some(blocked);
  return (
    <div>
      <p className="text-ink-700">{t.challenges.statusHelp[status]}{(status === 'draft' || status === 'published') && !anyBlocked && ` ${t.match.company.before[status]}`}</p>
      {reach}
      {later && ['published', 'recruiting', 'active'].includes(status) && (
        <p className="mt-2 text-[15px] text-ink-600">{fmt(t.challenges.startsLater, later)} <Link href={`/challenges/${challengeId}/edit?step=3`} className="link">{t.challenges.changeDates}</Link></p>
      )}
      {anyBlocked && (
        <PublishChecklist id={checklistId} missing={missing} title={status === 'draft' ? t.challenges.publishMissing : t.challenges.openMissing} />
      )}
      {finish && <div className="mt-3">{finish}</div>}
      {options.length > 0 && (
        <ActionForm action={setChallengeStatus} className={finish ? 'mt-2' : 'mt-3'} notice={t.common.saved}>
          <input type="hidden" name="challenge_id" value={challengeId} />
          <div className="flex flex-col gap-2">
            {options.map((next) => (
              <SubmitButton key={next} name="status" value={next} className={next === 'recruiting' && (status === 'draft' || status === 'published') ? 'btn-primary' : 'btn-outline'} disabled={blocked(next)}
                describedBy={blocked(next) ? checklistId : undefined}>
                {status === 'draft' && next === 'recruiting' ? t.challenges.publishNow : status === 'draft' && next === 'published' ? t.challenges.moves.announce : t.challenges.moves[next]}
              </SubmitButton>
            ))}
          </div>
        </ActionForm>
      )}
    </div>
  );
}

export function CandidateCard({ app, canDecide }: { app: CandidateApplication; canDecide: boolean }) {
  const { t, locale } = useI18n();
  const D = t.challenges.detail;
  const decidable = canDecide && (app.status === 'submitted' || app.status === 'shortlisted');
  return (
    <article className="card p-5 sm:p-6">
      <div className="flex items-start gap-3.5">
        <Avatar name={app.student.full_name} />
        <div className="min-w-0 flex-1">
          <Link href={`/talent/${app.student.id}`} className="font-display text-lg font-bold leading-snug text-ink-950 hover:underline">{app.student.full_name}</Link>
          <p className="text-sm text-ink-500">{[app.student.career, app.student.university, app.student.semester ? fmt(t.certificate.semester, { n: app.student.semester }) : null].filter(Boolean).join(DOT)}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-500"><StatusBadge status={app.status} label={t.status.application[app.status]} /> {formatRelative(locale, app.created_at)}</p>
        </div>
        {app.score !== null && <span title={t.challenges.compatibility}><HexProgress value={app.score} label={app.score} size={62} /></span>}
      </div>
      <p className="mt-4 whitespace-pre-line text-ink-800">{app.motivation}</p>
      {app.availability_note && <p className="mt-1.5 text-sm text-ink-500">{app.availability_note}</p>}
      {app.match && (
        <details className="group mt-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">{D.matchWhy} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
          <div className="pt-1"><MatchBreakdown match={app.match} /></div>
        </details>
      )}
      {app.decision_note && <p className="mt-3 border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700">{app.decision_note}</p>}
      {decidable && (
        <ActionForm action={decideApplication} className="mt-4 border-t border-ink-200 pt-4" notice={(s) => D.decided[s.message as keyof typeof D.decided] ?? t.common.saved}>
          <input type="hidden" name="application_id" value={app.id} />
          <label htmlFor={`note-${app.id}`} className="sr-only">{D.decisionNote}</label>
          <input id={`note-${app.id}`} name="note" className="input mb-2" placeholder={D.decisionNote} maxLength={1000} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="decision" value="accept" className="btn-primary">{D.accept}</SubmitButton>
            {app.status === 'submitted' && <SubmitButton name="decision" value="shortlist" className="btn-outline">{D.shortlist}</SubmitButton>}
            <SubmitButton name="decision" value="reject" className="btn-ghost text-danger-700">{D.reject}</SubmitButton>
          </div>
        </ActionForm>
      )}
    </article>
  );
}

export function EndAssignmentDialog({ assignmentId, label }: { assignmentId: string; label: string }) {
  const { t } = useI18n();
  return (
    <Dialog trigger={label} title={label} triggerClassName="btn-ghost btn-sm text-danger-700">
      <ActionForm action={endAssignment} className="space-y-3" notice={t.common.saved}>
        <input type="hidden" name="assignment_id" value={assignmentId} />
        <Field as="textarea" label={t.challenges.detail.leaveReason} name="reason" required minLength={5} maxLength={600} rows={3} />
        <SubmitButton className="btn-danger">{label}</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
