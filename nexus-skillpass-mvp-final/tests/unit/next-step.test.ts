import { describe, expect, it } from 'vitest';
import { interviewsToDo } from '@/lib/interviews';
import { hoursFrom, startsLater, toCorrect, underWay } from '@/lib/progress';
import type { Evidence } from '@/lib/types';
import { companyStep, profileReady, studentRoute, studentStep, universityStep, type StudentSituation } from '@/lib/next-step';
import type { AskedInterview } from '@/lib/types';

const student = (change: { profile?: boolean; credential?: boolean; public?: boolean; draft?: number; pending?: number; applications?: number; active?: number; later?: boolean; back?: boolean; evidence?: number } = {}): StudentSituation => ({
  progress: { profile: change.profile ?? true, credential: change.credential ?? false, public: change.public ?? false },
  stats: { draft_vath: change.draft ?? 0, pending_vath: change.pending ?? 0, open_applications: change.applications ?? 0 },
  activeChallenges: change.active ?? 0, startsLater: change.later, toCorrect: change.back, unsentEvidence: change.evidence,
});

describe("what comes next for a student", () => {
  it('goes from the profile to the credential in the order of the journey', () => {
    expect(studentStep(student({ profile: false }))).toBe('profile');
    expect(studentStep(student())).toBe('apply');
    expect(studentStep(student({ applications: 1 }))).toBe('waitingSelection');
    expect(studentStep(student({ active: 1 }))).toBe('log');
    expect(studentStep(student({ active: 1, pending: 3 }))).toBe('waitingReview');
    // Something written and not sent matters more than what already waits for the company.
    expect(studentStep(student({ active: 1, pending: 3, draft: 2 }))).toBe('submit');
    expect(studentStep(student({ credential: true }))).toBe('publish');
    expect(studentStep(student({ credential: true, public: true }))).toBe('share');
  });

  it('never lets an unfinished profile hide the work under way', () => {
    expect(studentStep(student({ profile: false, active: 1 }))).toBe('log');
    expect(studentStep(student({ profile: false, active: 1, draft: 4 }))).toBe('submit');
    expect(studentStep(student({ profile: false, credential: true }))).toBe('publish');
    expect(studentRoute(student({ profile: false, active: 1 }))).toEqual(['done', 'done', 'now', 'next']);
  });

  it('puts first what the supervisor sent back, and then sending its new version', () => {
    expect(studentStep(student({ active: 1, back: true, draft: 3, pending: 2 }))).toBe('correct');
    expect(studentStep(student({ active: 1, evidence: 1 }))).toBe('submit');
    // Sent again without hours of its own: it is being reviewed all the same.
    const again = student({ active: 1 });
    expect(studentStep({ ...again, stats: { ...again.stats, pending_validations: 1 } })).toBe('waitingReview');
    const mine = (id: string, status: string, previous_id: string | null = null, is_mine = true) => ({ id, status, previous_id, is_mine }) as unknown as Evidence;
    expect(toCorrect([mine('a', 'reviewed'), mine('b', 'approved'), mine('c', 'reviewed', null, false)]).map((e) => e.id)).toEqual(['a']);
    // Corrected: its next version is already there.
    expect(toCorrect([mine('a', 'reviewed'), mine('d', 'draft', 'a')])).toEqual([]);
  });

  it('says when a challenge begins instead of asking for hours nobody can log yet', () => {
    expect(studentStep(student({ active: 1, later: true }))).toBe('soon');
    expect(studentStep(student({ active: 1, later: true, draft: 2 }))).toBe('submit');
    // The rule of the database (sp_save_vath): two weeks before the start.
    expect(hoursFrom('2027-01-18')).toBe('2027-01-04');
    expect(startsLater('2027-01-18', '2027-01-03')).toBe(true);
    expect(startsLater('2027-01-18', '2027-01-04')).toBe(false);
    expect(startsLater(null, '2027-01-04')).toBe(false);
  });

  it('counts a profile as finished with what the form asks for: the career and three skills', () => {
    expect(profileReady({ onboarding_completed: true, career: 'Ingeniería Industrial' }, 3)).toBe(true);
    expect(profileReady({ onboarding_completed: true, career: 'Ingeniería Industrial' }, 2)).toBe(false);
    expect(profileReady({ onboarding_completed: true, career: ' ' }, 5)).toBe(false);
    expect(profileReady({ onboarding_completed: false, career: 'Derecho' }, 5)).toBe(false);
  });

  it('shows where one is on the way, and everything done once there is a credential and nothing under way', () => {
    expect(studentRoute(student({ profile: false }))).toEqual(['now', 'next', 'next', 'next']);
    expect(studentRoute(student())).toEqual(['done', 'now', 'next', 'next']);
    expect(studentRoute(student({ active: 1 }))).toEqual(['done', 'done', 'now', 'next']);
    expect(studentRoute(student({ active: 1, credential: true }))).toEqual(['done', 'done', 'now', 'next']);
    expect(studentRoute(student({ credential: true }))).toEqual(['done', 'done', 'done', 'done']);
  });
});

describe('interviews', () => {
  const DAY = 86_400_000;
  const now = Date.parse('2027-02-01T12:00:00Z');
  const asked = (days: number, change: Partial<AskedInterview> = {}): AskedInterview => ({
    id: String(days), status: 'accepted', kind: 'job', position: 'Analista', message: '', note: '', result: null, asked_by: 'Laura Ríos', student: { name: 'María Torres', email: null, credential: null },
    created_at: new Date(now - (days + 1) * DAY).toISOString(), sent_at: null, decided_at: new Date(now - days * DAY).toISOString(), ...change,
  });
  it('are the first thing a student hears of, whatever else is under way', () => {
    expect(studentStep({ progress: { profile: true, credential: true, public: true }, stats: { draft_vath: 5, pending_vath: 0, open_applications: 0 }, activeChallenges: 1, toCorrect: true, interviews: 1 })).toBe('interview');
  });
  it('ask a company to write when they are accepted, and two weeks later what came out of them', () => {
    const items = [asked(1), asked(8), asked(20), asked(20, { id: 'told', result: 'hired' }), asked(70), asked(0, { id: 'waiting', status: 'waiting', decided_at: null }), asked(0, { id: 'sent', status: 'sent', decided_at: null }), asked(2, { id: 'no', status: 'declined' })];
    const { write, tell, waiting, open } = interviewsToDo(items, now);
    expect([write, tell, waiting].map((l) => l.map((i) => i.id))).toEqual([['1'], ['20'], ['waiting']]);
    // What it still has open: neither what ended nor what was turned down.
    expect(open.map((i) => i.id)).toEqual(['1', '8', '20', '70', 'waiting', 'sent']);
  });
});

describe('a participation', () => {
  it('is over once its challenge finishes, with or without a credential', () => {
    for (const challenge_status of ['published', 'recruiting', 'active', 'under_review']) expect(underWay({ status: 'active', challenge_status })).toBe(true);
    for (const challenge_status of ['completed', 'archived']) expect(underWay({ status: 'active', challenge_status })).toBe(false);
    expect(underWay({ status: 'completed', challenge_status: 'active' })).toBe(false);
  });
});

describe('what comes next for a company', () => {
  const base = { verified: true, canManage: true, validations: 0, candidates: 0, challenges: 3 };
  it('puts first the students who wait for an answer', () => {
    expect(companyStep({ ...base, validations: 2, candidates: 5 })).toBe('review');
    expect(companyStep({ ...base, candidates: 5 })).toBe('candidates');
    expect(companyStep(base)).toBe('quiet');
    expect(companyStep({ ...base, challenges: 0 })).toBe('first');
    expect(companyStep({ ...base, verified: false, challenges: 0 })).toBe('pending');
  });
  it('takes a challenge from the draft to the work', () => {
    expect(companyStep({ ...base, verified: false, challenges: 1, drafts: 1 })).toBe('pendingDraft');
    expect(companyStep({ ...base, challenges: 1, drafts: 1 })).toBe('draft');
    expect(companyStep({ ...base, staffed: 1, drafts: 1 })).toBe('start');
    // Whoever still waits for an answer goes before starting.
    expect(companyStep({ ...base, staffed: 1, candidates: 1 })).toBe('candidates');
    expect(companyStep({ ...base, finished: 1, untold: 1, drafts: 1 })).toBe('finish');
    expect(companyStep({ ...base, untold: 1, drafts: 1 })).toBe('tell');
    // Somebody waits for a message more than a candidate waits for an answer; how it ended can wait.
    const interviews = { waiting: 1, write: 1, tell: 1 };
    expect(companyStep({ ...base, candidates: 1, interviews })).toBe('interview');
    expect(companyStep({ ...base, validations: 1, interviews })).toBe('review');
    expect(companyStep({ ...base, drafts: 1, interviews: { ...interviews, write: 0 } })).toBe('interviewResult');
    expect(companyStep({ ...base, verified: false, drafts: 1, interviews })).toBe('pendingInterview');
  });
  it('never asks a supervisor for what only a manager can do', () => {
    expect(companyStep({ ...base, canManage: false, candidates: 5, challenges: 0 })).toBe('supervisorQuiet');
    expect(companyStep({ ...base, canManage: false, validations: 1 })).toBe('review');
    // Except how it went, which they know better than anybody.
    expect(companyStep({ ...base, canManage: false, untold: 1 })).toBe('tell');
  });
});

describe('what comes next for a university', () => {
  const base = { students: 20, requests: 0, stalled: 0, waiting: 0 };
  it('answers requests first, then looks after who stopped, then what waits for a company', () => {
    expect(universityStep({ ...base, requests: 1, stalled: 3 })).toBe('requests');
    expect(universityStep({ ...base, students: 0 })).toBe('invite');
    expect(universityStep({ ...base, stalled: 3, waiting: 2 })).toBe('stalled');
    expect(universityStep({ ...base, waiting: 2 })).toBe('waiting');
    expect(universityStep(base)).toBe('quiet');
  });
});
