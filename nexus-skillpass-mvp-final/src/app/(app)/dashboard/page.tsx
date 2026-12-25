import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AdminDashboard, type AdminOverview } from '@/components/dashboards/admin-dashboard';
import { CompanyDashboard, type CompanyDashboardData } from '@/components/dashboards/company-dashboard';
import { StudentDashboard, type StudentDashboardData } from '@/components/dashboards/student-dashboard';
import { UniversityDashboard, type UniversityData, type UniversityRequests } from '@/components/dashboards/university-dashboard';
import { InvitationsPanel } from '@/components/invitations';
import { RoleGuideCard } from '@/components/role-guide-card';
import { HELP_STEP_LINKS, ROLE_GUIDE_COOKIE, isHelpRole } from '@/lib/help';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { publicDemoUrl } from '@/lib/server/env';
import { underWay } from '@/lib/progress';
import { getMfaState } from '@/lib/server/mfa';
import type { AdminInterviews, AppErrorLog, Interviews, MyUniversity, PendingInvitation, SkillPassMe, UniversityPilot, Workspace } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.dashboard };
}

export default async function DashboardPage() {
  const me = await requireMe();
  const { t, locale } = await getMessages();
  // Staff accounts answer organization invitations here (databases without 20261203000002 have none to answer).
  const invitations = ['company', 'supervisor', 'university'].includes(me.profile.role)
    ? await read<PendingInvitation[]>('sp_my_invitations').catch(() => [])
    : [];
  const pending = invitations.length > 0 ? <InvitationsPanel invitations={invitations} context="dashboard" /> : null;
  // Getting started (improvement B7): the role's first steps until the person hides them. Students have their progress card.
  const role = me.profile.role;
  const guided = role !== 'student' && isHelpRole(role) && (await cookies()).get(ROLE_GUIDE_COOKIE)?.value !== 'hidden';
  const guide = (done: boolean[]) => (guided ? (
    <RoleGuideCard title={fmt(t.help.roleCard.title, { role: t.roles[role] })} guideHref={`/help#${role}`} openLabel={t.help.roleCard.open} hideLabel={t.help.roleCard.hide} doneLabel={t.help.roleCard.done}
      steps={t.help.roles[role].steps.slice(0, 3).map((step, i) => ({ title: step.title, href: HELP_STEP_LINKS[role][i], done: done[i] ?? false }))} />
  ) : null);
  switch (me.profile.role) {
    case 'student': {
      const [data, skillpass, interviews] = await Promise.all([
        read<StudentDashboardData>('sp_student_dashboard'), read<SkillPassMe>('sp_skillpass_me'),
        // Databases without migration 20261225000004 have no interviews.
        read<Interviews>('sp_interviews').catch(() => null),
      ]);
      const active = data.assignments.filter(underWay);
      // What the dashboard's own data does not say about the work under way: when it begins and what was sent back.
      const work = (await Promise.all(active.slice(0, 3).map((a) => read<Workspace | null>('sp_workspace', { challenge_id: a.challenge_id }).catch(() => null)))).filter((w) => w?.challenge && !w.forbidden) as Workspace[];
      return <StudentDashboard me={me} t={t} locale={locale} data={data} skillpass={skillpass} work={work}
        interviews={interviews?.side === 'student' ? interviews.items.filter((i) => i.status === 'sent') : []}
        // Databases without migration 20261103000001 have no membership requests yet.
        membership={me.profile.university_id ? null : await read<MyUniversity>('sp_my_university').catch(() => null)} />;
    }
    case 'company':
    case 'supervisor': {
      const [data, untold, interviews] = await Promise.all([
        read<CompanyDashboardData>('sp_company_dashboard'),
        // Databases without migration 20261225000002 keep no outcomes to ask for.
        read<{ id: string; title: string }[]>('sp_outcomes_pending').catch(() => []),
        read<Interviews>('sp_interviews').catch(() => null),
      ]);
      const starting = guided && Boolean(data.organization) && !data.challenges.some((c) => c.status !== 'draft');
      const team = starting && role === 'company' ? await read<{ members: unknown[]; invitations: unknown[] } | null>('sp_org_overview').catch(() => null) : null;
      const done = role === 'company'
        ? [true, (team?.members.length ?? 0) > 1 || (team?.invitations.length ?? 0) > 0, (data.challenges ?? []).length > 0]
        : [true, starting && Boolean((await getMfaState()).factorId)];
      return <>{pending}<CompanyDashboard t={t} locale={locale} data={data} untold={untold} interviews={interviews?.side === 'company' ? interviews.items : []} guide={starting ? guide(done) : null} /></>;
    }
    case 'university':
      return <>{pending}<UniversityDashboard t={t} locale={locale} data={await read<UniversityData>('sp_university_dashboard')} guide={guide([true])}
        // Real accounts can look at the public demo, on its own site, while there is nothing of theirs to show.
        demoHref={me.mode === 'demo' || !publicDemoUrl() ? null : '/demo'}
        pilot={await read<UniversityPilot>('sp_university_pilot').catch(() => null)}
        // Databases without migration 20261103000001 have no membership requests yet.
        requests={await read<UniversityRequests>('sp_university_requests').catch(() => null)} /></>;
    case 'admin':
      return <AdminDashboard t={t} locale={locale} data={await read<AdminOverview>('sp_admin_overview')}
        // Databases without migration 20261205000002 have no error log.
        waiting={(await read<AdminInterviews>('sp_admin_interviews', { limit: 0 }).catch(() => null))?.waiting_for}
        errors={(await read<AppErrorLog>('sp_admin_app_errors', { status: 'open', limit: 0 }).catch(() => null))?.summary ?? null} />;
  }
}
