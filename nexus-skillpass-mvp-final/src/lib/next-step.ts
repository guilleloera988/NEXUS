/** What a student should do now, from what the dashboard already knows. The order is the order of the journey. */
export type StudentStep = 'profile' | 'submit' | 'waitingReview' | 'log' | 'waitingSelection' | 'publish' | 'share' | 'apply';

export interface StudentSituation {
  progress: { profile: boolean; credential: boolean; public: boolean };
  stats: { draft_vath: number; pending_vath: number; open_applications: number };
  activeChallenges: number;
}

export function studentStep({ progress, stats, activeChallenges }: StudentSituation): StudentStep {
  if (!progress.profile) return 'profile';
  if (activeChallenges > 0) return Number(stats.draft_vath) > 0 ? 'submit' : Number(stats.pending_vath) > 0 ? 'waitingReview' : 'log';
  if (stats.open_applications > 0) return 'waitingSelection';
  if (progress.credential) return progress.public ? 'share' : 'publish';
  return 'apply';
}

/** Where one is on the way to a credential: profile → challenge → progress → credential. */
export function studentRoute({ progress, activeChallenges }: Pick<StudentSituation, 'activeChallenges'> & { progress: StudentSituation['progress'] }): ('done' | 'now' | 'next')[] {
  const reached = !progress.profile ? 0 : activeChallenges > 0 ? 2 : progress.credential ? 4 : 1;
  return [0, 1, 2, 3].map((i) => (i < reached ? 'done' : i === reached ? 'now' : 'next'));
}

export type CompanyStep = 'pending' | 'review' | 'candidates' | 'first' | 'quiet' | 'supervisorQuiet';
export function companyStep({ verified, canManage, validations, candidates, challenges }: { verified: boolean; canManage: boolean; validations: number; candidates: number; challenges: number }): CompanyStep {
  if (validations > 0) return 'review';
  if (!canManage) return 'supervisorQuiet';
  if (!verified) return 'pending';
  if (candidates > 0) return 'candidates';
  return challenges === 0 ? 'first' : 'quiet';
}

export type UniversityStep = 'requests' | 'invite' | 'stalled' | 'waiting' | 'quiet';
export function universityStep({ students, requests, stalled, waiting }: { students: number; requests: number; stalled: number; waiting: number }): UniversityStep {
  if (requests > 0) return 'requests';
  if (students === 0) return 'invite';
  return stalled > 0 ? 'stalled' : waiting > 0 ? 'waiting' : 'quiet';
}
