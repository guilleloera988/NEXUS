import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AdminDashboard, type AdminOverview } from '@/components/dashboards/admin-dashboard';
import { CompanyDashboard } from '@/components/dashboards/company-dashboard';
import { StudentDashboard } from '@/components/dashboards/student-dashboard';
import { UniversityDashboard, type UniversityData, type UniversityRequests } from '@/components/dashboards/university-dashboard';
import { InvitationsPanel } from '@/components/invitations';
import { RoleGuideCard } from '@/components/role-guide-card';
import { HELP_STEP_LINKS, ROLE_GUIDE_COOKIE, isHelpRole } from '@/lib/help';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { AppErrorLog, MyUniversity, PendingInvitation, SkillPassMe, UniversityPilot } from '@/lib/types';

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
  const guide = role !== 'student' && isHelpRole(role) && (await cookies()).get(ROLE_GUIDE_COOKIE)?.value !== 'hidden' ? (
    <RoleGuideCard title={fmt(t.help.roleCard.title, { role: t.roles[role] })} guideHref={`/help#${role}`} openLabel={t.help.roleCard.open} hideLabel={t.help.roleCard.hide}
      steps={t.help.roles[role].steps.slice(0, 3).map((step, i) => ({ title: step.title, href: HELP_STEP_LINKS[role][i] }))} />
  ) : null;
  switch (me.profile.role) {
    case 'student': {
      const [data, skillpass] = await Promise.all([read<Parameters<typeof StudentDashboard>[0]['data']>('sp_student_dashboard'), read<SkillPassMe>('sp_skillpass_me')]);
      return <StudentDashboard me={me} t={t} locale={locale} data={data} skillpass={skillpass}
        // Databases without migration 20261103000001 have no membership requests yet.
        membership={me.profile.university_id ? null : await read<MyUniversity>('sp_my_university').catch(() => null)} />;
    }
    case 'company':
    case 'supervisor':
      return <>{pending}<CompanyDashboard t={t} locale={locale} data={await read('sp_company_dashboard')} guide={guide} /></>;
    case 'university':
      return <>{pending}<UniversityDashboard t={t} locale={locale} data={await read<UniversityData>('sp_university_dashboard')} guide={guide}
        pilot={await read<UniversityPilot>('sp_university_pilot').catch(() => null)}
        // Databases without migration 20261103000001 have no membership requests yet.
        requests={await read<UniversityRequests>('sp_university_requests').catch(() => null)} /></>;
    case 'admin':
      return <AdminDashboard t={t} locale={locale} data={await read<AdminOverview>('sp_admin_overview')}
        // Databases without migration 20261205000002 have no error log.
        errors={(await read<AppErrorLog>('sp_admin_app_errors', { status: 'open', limit: 0 }).catch(() => null))?.summary ?? null} />;
  }
}
