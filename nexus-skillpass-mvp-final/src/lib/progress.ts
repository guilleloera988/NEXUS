import type { Evidence } from './types';

/** The task of a progress entry that is not on the board yet: logProgress (actions/workspace.ts) creates it. */
export const NEW_TASK = 'new';

/** The first day whose hours count (YYYY-MM-DD): two weeks before the start, the rule of sp_save_vath. */
export function hoursFrom(start: string | null | undefined) {
  if (!start) return null;
  const day = new Date(`${start}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 14);
  return day.toISOString().slice(0, 10);
}

/** Whether nobody can log hours yet; `today` is the calendar day where the person is. */
export const startsLater = (start: string | null | undefined, today: string) => today < (hoursFrom(start) ?? '');

/** Whether a participation goes on: once its challenge finishes it is over, with or without a credential. */
export const underWay = (a: { status: string; challenge_status: string }) => a.status === 'active' && !['completed', 'archived'].includes(a.challenge_status);

/** One's own evidence that the supervisor sent back and that has no newer version yet. */
export const toCorrect = (evidence: readonly Evidence[]) =>
  evidence.filter((e) => e.is_mine && e.status === 'reviewed' && !evidence.some((x) => x.previous_id === e.id));
