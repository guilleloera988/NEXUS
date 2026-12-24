import { describe, expect, it } from 'vitest';
import { companyStep, studentRoute, studentStep, universityStep, type StudentSituation } from '@/lib/next-step';

const student = (change: { profile?: boolean; credential?: boolean; public?: boolean; draft?: number; pending?: number; applications?: number; active?: number } = {}): StudentSituation => ({
  progress: { profile: change.profile ?? true, credential: change.credential ?? false, public: change.public ?? false },
  stats: { draft_vath: change.draft ?? 0, pending_vath: change.pending ?? 0, open_applications: change.applications ?? 0 },
  activeChallenges: change.active ?? 0,
});

describe("what comes next for a student", () => {
  it('goes from the profile to the credential in the order of the journey', () => {
    expect(studentStep(student({ profile: false, active: 1, draft: 4 }))).toBe('profile');
    expect(studentStep(student())).toBe('apply');
    expect(studentStep(student({ applications: 1 }))).toBe('waitingSelection');
    expect(studentStep(student({ active: 1 }))).toBe('log');
    expect(studentStep(student({ active: 1, pending: 3 }))).toBe('waitingReview');
    // Something written and not sent matters more than what already waits for the company.
    expect(studentStep(student({ active: 1, pending: 3, draft: 2 }))).toBe('submit');
    expect(studentStep(student({ credential: true }))).toBe('publish');
    expect(studentStep(student({ credential: true, public: true }))).toBe('share');
  });

  it('shows where one is on the way, and everything done once there is a credential and nothing under way', () => {
    expect(studentRoute(student({ profile: false }))).toEqual(['now', 'next', 'next', 'next']);
    expect(studentRoute(student())).toEqual(['done', 'now', 'next', 'next']);
    expect(studentRoute(student({ active: 1 }))).toEqual(['done', 'done', 'now', 'next']);
    expect(studentRoute(student({ active: 1, credential: true }))).toEqual(['done', 'done', 'now', 'next']);
    expect(studentRoute(student({ credential: true }))).toEqual(['done', 'done', 'done', 'done']);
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
  it('never asks a supervisor for what only a manager can do', () => {
    expect(companyStep({ ...base, canManage: false, candidates: 5, challenges: 0 })).toBe('supervisorQuiet');
    expect(companyStep({ ...base, canManage: false, validations: 1 })).toBe('review');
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
