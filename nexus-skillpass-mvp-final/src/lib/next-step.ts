/** What a student should do now, from what the dashboard already knows. The order is the order of the journey. */
export type StudentStep = 'interview' | 'profile' | 'soon' | 'correct' | 'submit' | 'waitingReview' | 'log' | 'waitingSelection' | 'publish' | 'share' | 'apply';

export interface StudentSituation {
  progress: { profile: boolean; credential: boolean; public: boolean };
  stats: { draft_vath: number; pending_vath: number; pending_validations?: number; open_applications: number };
  activeChallenges: number;
  /** Their only challenge has not begun: no hours can be logged yet. */
  startsLater?: boolean;
  /** The supervisor sent something back and it is still as it was. */
  toCorrect?: boolean;
  /** Evidence added and not sent (a corrected version has no hours of its own). */
  unsentEvidence?: number;
  /** Companies that wait to know whether they accept an interview. */
  interviews?: number;
}

/** Enough to match challenges and for a company to choose: the career and three skills. The biography is optional. */
export const profileReady = (profile: { onboarding_completed: boolean; career: string | null }, skills: number) =>
  profile.onboarding_completed && Boolean(profile.career?.trim()) && skills >= 3;

export function studentStep({ progress, stats, activeChallenges, startsLater, toCorrect, unsentEvidence = 0, interviews = 0 }: StudentSituation): StudentStep {
  // What everything else is for, and somebody waits for the answer.
  if (interviews > 0) return 'interview';
  // Work under way comes first: this week's hours cannot wait and the profile can.
  if (activeChallenges > 0) {
    if (toCorrect) return 'correct';
    if (Number(stats.draft_vath) > 0 || unsentEvidence > 0) return 'submit';
    return Number(stats.pending_vath) > 0 || Number(stats.pending_validations ?? 0) > 0 ? 'waitingReview' : startsLater ? 'soon' : 'log';
  }
  if (!progress.profile && !progress.credential) return 'profile';
  if (stats.open_applications > 0) return 'waitingSelection';
  if (progress.credential) return progress.public ? 'share' : 'publish';
  return 'apply';
}

/** Where one is on the way to a credential: profile → challenge → progress → credential. */
export function studentRoute({ progress, activeChallenges }: Pick<StudentSituation, 'activeChallenges'> & { progress: StudentSituation['progress'] }): ('done' | 'now' | 'next')[] {
  const reached = activeChallenges > 0 ? 2 : progress.credential ? 4 : progress.profile ? 1 : 0;
  return [0, 1, 2, 3].map((i) => (i < reached ? 'done' : i === reached ? 'now' : 'next'));
}

export type CompanyStep = 'pending' | 'pendingDraft' | 'pendingInterview' | 'review' | 'interview' | 'candidates' | 'start' | 'finish' | 'tell' | 'interviewResult' | 'draft' | 'first' | 'quiet' | 'supervisorQuiet';
/** `staffed`: open calls that already have somebody accepted; `finished`: under way with a credential for everybody; `untold`: just finished, and nobody has said how it went; `drafts`: written and not published;
 * `interviews`: the ones that wait for the company to be verified, that were just accepted and that nobody has said how they ended (lib/interviews.ts). */
export function companyStep({ verified, canManage, validations, candidates, challenges, staffed = 0, finished = 0, untold = 0, drafts = 0, interviews = { waiting: 0, write: 0, tell: 0 } }: {
  verified: boolean; canManage: boolean; validations: number; candidates: number; challenges: number; staffed?: number; finished?: number; untold?: number; drafts?: number; interviews?: Record<'waiting' | 'write' | 'tell', number>;
}): CompanyStep {
  if (validations > 0) return 'review';
  if (!canManage) return untold > 0 ? 'tell' : 'supervisorQuiet';
  if (!verified) return interviews.waiting > 0 ? 'pendingInterview' : drafts > 0 ? 'pendingDraft' : 'pending';
  if (interviews.write > 0) return 'interview';
  if (candidates > 0) return 'candidates';
  if (staffed > 0) return 'start';
  if (finished > 0) return 'finish';
  if (untold > 0) return 'tell';
  if (interviews.tell > 0) return 'interviewResult';
  if (drafts > 0) return 'draft';
  return challenges === 0 ? 'first' : 'quiet';
}

export type UniversityStep = 'requests' | 'invite' | 'stalled' | 'waiting' | 'quiet';
export function universityStep({ students, requests, stalled, waiting }: { students: number; requests: number; stalled: number; waiting: number }): UniversityStep {
  if (requests > 0) return 'requests';
  if (students === 0) return 'invite';
  return stalled > 0 ? 'stalled' : waiting > 0 ? 'waiting' : 'quiet';
}
