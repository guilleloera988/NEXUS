import type { AskedInterview } from './types';

const DAY = 86_400_000;

/**
 * What a company's interviews ask of it now: to write to whoever has just accepted, and two weeks later to say what came
 * out of it. In between the interview happens outside SkillPass, and nothing is asked.
 */
export function interviewsToDo(items: readonly AskedInterview[], now = Date.now()) {
  const accepted = items.filter((i) => i.status === 'accepted' && !i.result);
  const days = (i: AskedInterview) => (now - Date.parse(i.decided_at ?? i.created_at)) / DAY;
  return {
    write: accepted.filter((i) => days(i) < 3),
    tell: accepted.filter((i) => days(i) >= 14 && days(i) < 60),
    waiting: items.filter((i) => i.status === 'waiting'),
    open: items.filter((i) => i.status === 'waiting' || i.status === 'sent' || accepted.includes(i)),
  };
}
