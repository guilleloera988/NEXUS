import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CompanyDashboard, type CompanyDashboardData } from '@/components/dashboards/company-dashboard';
import { StudentDashboard } from '@/components/dashboards/student-dashboard';
import { UniversityDashboard, type UniversityData } from '@/components/dashboards/university-dashboard';
import { dictionaries, fmt } from '@/lib/i18n';

/** What somebody sees in their first days, when there is little or nothing of theirs to show. */
const t = dictionaries.es;
const guide = createElement('p', null, 'PRIMEROS PASOS');

type Challenge = CompanyDashboardData['challenges'][number];
const challenge = (change: Partial<Challenge> = {}): Challenge => ({
  id: 'reto', title: 'Ordenar el almacén', status: 'draft', end_date: null, max_participants: 2, estimated_vath: 40, participants: 0,
  pending_applications: 0, pending_validations: 0, verified_hours: 0, tasks_total: 0, tasks_done: 0, ...change,
});
const company = (challenges: Challenge[] = [], verified = true): CompanyDashboardData => ({
  organization: { id: 'o', name: 'Nova', verification_status: verified ? 'verified' : 'pending', industry: '', location: '' }, can_manage: true,
  stats: { challenges: challenges.length, active: 0, open: 0, completed: 0, participants: 0, pending_applications: 0, pending_validations: 0, evidence_pending: 0, credentials: 0, verified_vath: 0 },
  challenges, pending_validations: [], recent_applications: [], observed_talent: [],
});
const companyHome = (data: CompanyDashboardData) => renderToStaticMarkup(createElement(CompanyDashboard, { data, t, locale: 'es', guide }));

describe('the home of a company', () => {
  const next = t.dashboard.company.next;
  it('shows the first steps, and no row of zeros, until something is published', () => {
    for (const data of [company(), company([challenge()])]) {
      expect(companyHome(data)).toContain('PRIMEROS PASOS');
      expect(companyHome(data)).not.toContain(t.dashboard.company.verifiedVath);
    }
    const published = companyHome(company([challenge({ status: 'recruiting' })]));
    expect(published).not.toContain('PRIMEROS PASOS');
    expect(published).toContain(t.dashboard.company.verifiedVath);
  });

  it('leads a new company to its first challenge, also while AINDEV verifies it', () => {
    for (const [data, step] of [[company(), next.first], [company([], false), next.pending]] as const) {
      const html = companyHome(data);
      expect(html).toContain(step.title);
      expect(html).toContain('href="/challenges/new"');
    }
  });

  it('takes it from the draft to the work with the name of the challenge', () => {
    for (const [data, step] of [
      [company([challenge()], false), next.pendingDraft],
      [company([challenge()]), next.draft],
      [company([challenge({ status: 'recruiting', participants: 1 })]), next.start],
    ] as const) {
      const html = companyHome(data);
      expect(html).toContain(step.title);
      expect(html).toContain(fmt(step.text, { challenge: 'Ordenar el almacén', n: 1, max: 2 }));
      expect(html).toContain('href="/challenges/reto"');
    }
    // Everybody has their credential: what is left is closing it.
    const done = { ...company([challenge({ status: 'active', participants: 1, verified_hours: 6 })]),
      observed_talent: [{ code: 'SKP', issued_at: '2026-12-20', student_id: 's', full_name: 'Ana', career: '', verified_hours: 6, challenge_title: 'Ordenar el almacén', competencies: 2 }] };
    expect(companyHome(done)).toContain(next.finish.title);
    expect(companyHome({ ...done, observed_talent: [] })).toContain(next.quiet.title);
    // Hours already confirmed: the work began, whatever the call says.
    expect(companyHome(company([challenge({ status: 'recruiting', participants: 1, verified_hours: 6 })]))).toContain(next.quiet.title);
  });
});

describe('the home of a university', () => {
  const U = t.dashboard.university;
  const none = { students: 0, participating: 0, challenges: 0, companies: 0, verified_vath: 0, completed_projects: 0, verified_competencies: 0, applications: 0 };
  const home = (data: Partial<UniversityData>, demoHref: string | null = '/demo') => renderToStaticMarkup(createElement(UniversityDashboard, {
    data: { organization: { id: 'u', name: 'Universidad de Prueba', campus: '', verification_status: 'verified' }, ...data }, pilot: null, requests: null, t, locale: 'es', guide, demoHref,
  }));

  it('says what to do and what will be there while AINDEV verifies it', () => {
    const html = home({ pending: true });
    expect(html).toContain(U.next.pending.title);
    expect(html).toContain('href="/organization"');
    expect(html).toContain('PRIMEROS PASOS');
    expect(html).toContain(U.preview.title);
    expect(html).toContain('href="/demo"');
    expect(home({ pending: true }, null)).not.toContain('href="/demo"');
  });

  it('keeps empty charts and an empty file away until there are students, and projects', () => {
    const invited = home({ stats: none });
    expect(invited).toContain(U.next.invite.title);
    expect(invited).not.toContain('students.csv');
    expect(invited).not.toContain(U.trend);
    const linked = home({ stats: { ...none, students: 12 } });
    expect(linked).toContain('students.csv');
    expect(linked).not.toContain('PRIMEROS PASOS');
    expect(linked).not.toContain(U.trend);
    expect(home({ stats: { ...none, students: 12, participating: 1 } })).toContain(U.trend);
  });
});

describe('the home of a student', () => {
  type Props = ComponentProps<typeof StudentDashboard>;
  const skills = ['a', 'b', 'c'].map((id) => ({ id, slug: id, name_es: id, name_en: id, category: 'technical' }));
  const home = (career: string, assignments: unknown[] = []) => renderToStaticMarkup(createElement(StudentDashboard, {
    me: { profile: { full_name: 'Ana Estudiante', onboarding_completed: true, career, bio: '' } },
    data: {
      stats: { active_challenges: assignments.length, completed_challenges: 0, verified_vath: 0, pending_vath: 0, draft_vath: 0, pending_validations: 0, verified_competencies: 0, credentials: 0, open_applications: 0 },
      assignments, applications: [], recommended: [],
      // What the database answers for somebody without a biography.
      progress: { profile: false, applied: false, assigned: false, evidence: false, hours_verified: false, competency_verified: false, credential: false, public: false },
    },
    skillpass: { declared_skills: skills, verified_competencies: [] }, membership: null, t, locale: 'es',
  } as unknown as Props));
  const next = t.dashboard.student.next;

  it('does not send back to the profile whoever filled what the form asks for', () => {
    expect(home('Ingeniería Industrial')).toContain(next.apply.title);
    expect(home('')).toContain(next.profile.title);
  });

  it('takes whoever was accepted straight to logging the work', () => {
    const accepted = [{ id: 'x', status: 'active', challenge_id: 'reto', title: 'Ordenar el almacén', challenge_status: 'active', end_date: null, estimated_vath: 40, organization_name: 'Nova', tasks_total: 0, tasks_done: 0, verified_hours: 0, pending_hours: 0, credential_code: null }];
    const html = home('', accepted);
    expect(html).toContain(next.log.title);
    expect(html).toContain('href="/workspace/reto?tab=progress&amp;new=1"');
  });
});
