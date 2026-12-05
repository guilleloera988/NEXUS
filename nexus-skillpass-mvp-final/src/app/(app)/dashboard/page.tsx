import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminDashboard, type AdminOverview } from '@/components/dashboards/admin-dashboard';
import { CompanyDashboard } from '@/components/dashboards/company-dashboard';
import { StudentDashboard } from '@/components/dashboards/student-dashboard';
import { UniversityDashboard, type UniversityData, type UniversityRequests } from '@/components/dashboards/university-dashboard';
import { InvitationsPanel } from '@/components/invitations';
import { getMessages } from '@/lib/i18n/server';
import { getMe, read } from '@/lib/server/backend';
import type { AppErrorLog, PendingInvitation } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.dashboard };
}

export default async function DashboardPage() {
  const me = await getMe();
  if (!me) redirect('/login');
  const { t, locale } = await getMessages();
  // Staff accounts answer organization invitations here (databases without 20261203000002 have none to answer).
  const invitations = ['company', 'supervisor', 'university'].includes(me.profile.role)
    ? await read<PendingInvitation[]>('sp_my_invitations').catch(() => [])
    : [];
  const pending = invitations.length > 0 ? <InvitationsPanel invitations={invitations} context="dashboard" /> : null;
  switch (me.profile.role) {
    case 'student':
      return <StudentDashboard me={me} t={t} locale={locale} data={await read('sp_student_dashboard')} />;
    case 'company':
    case 'supervisor':
      return <>{pending}<CompanyDashboard me={me} t={t} locale={locale} data={await read('sp_company_dashboard')} /></>;
    case 'university':
      return <>{pending}<UniversityDashboard t={t} locale={locale} data={await read<UniversityData>('sp_university_dashboard')}
        // Databases without migration 20261103000001 have no membership requests yet.
        requests={await read<UniversityRequests>('sp_university_requests').catch(() => null)} /></>;
    case 'admin':
      return <AdminDashboard t={t} locale={locale} data={await read<AdminOverview>('sp_admin_overview')}
        // Databases without migration 20261205000002 have no error log.
        errors={(await read<AppErrorLog>('sp_admin_app_errors', { status: 'open', limit: 0 }).catch(() => null))?.summary ?? null} />;
  }
}
