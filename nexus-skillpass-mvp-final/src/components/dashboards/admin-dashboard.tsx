import Link from 'next/link';
import { OrganizationDecision } from '@/components/organization-decision';
import { Alert, Card, Figures, PageHeader } from '@/components/ui/primitives';
import { DOT, formatHours, formatNumber, formatRelative } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { AppErrorLog } from '@/lib/types';

export interface AdminOverview {
  stats: {
    users: Record<string, number> | null; organizations: Record<string, number> | null; challenges: Record<string, number> | null;
    applications: number; assignments: number; evidence: Record<string, number> | null; vath_submitted: number; vath_verified: number;
    validations_pending: number; validations_completed: number; credentials_active: number; credentials_revoked: number;
    verified_competencies: number; incidents_open: number;
  };
  pending_organizations: { id: string; name: string; kind: string; created_at: string; location: string; website: string }[];
  recent_audit: { id: string; action: string; entity_type: string; created_at: string; actor_name: string | null; subject_name: string | null }[];
  open_incidents: { id: string; category: string; description: string; status: string; created_at: string }[];
}

/** What an entry of the audit log says, in words (the texts people already see in their own data). */
export const auditLabel = (t: Messages, action: string) => (t.myData.actions as Record<string, string>)[action] ?? action.replaceAll('_', ' ');

const sum = (r: Record<string, number> | null) => Object.values(r ?? {}).reduce((a, b) => a + Number(b), 0);

/** `waiting`: how many students each organization wants to interview as soon as it is verified. */
export function AdminDashboard({ data, errors, waiting = {}, t, locale }: { data: AdminOverview; errors?: AppErrorLog['summary'] | null; waiting?: Record<string, number>; t: Messages; locale: Locale }) {
  const A = t.dashboard.admin;
  const s = data.stats;
  return (
    <>
      <PageHeader title={A.title} subtitle={A.subtitle} />
      {errors && errors.open > 0 && (
        <Alert tone="warning" className="mb-6">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{fmt(errors.open === 1 ? t.adminErrors.dashboardAlertOne : t.adminErrors.dashboardAlert, { n: formatNumber(locale, errors.open), hits: formatNumber(locale, errors.occurrences_24h) })}</span>
            <Link href="/admin/errors" className="font-semibold underline">{t.adminErrors.dashboardLink}</Link>
          </span>
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <Card title={A.pendingOrgs}>
          {data.pending_organizations.length === 0 ? <p className="text-ink-600">{A.noPending}</p> : (
            <ul className="divide-y divide-ink-200">
              {data.pending_organizations.map((o) => (
                <li key={o.id} id={o.id} className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-bold">{o.name}</p>
                    <p className="text-sm text-ink-500">{[t.roles[o.kind as 'company' | 'university'] ?? o.kind, o.location, formatRelative(locale, o.created_at)].filter(Boolean).join(DOT)}</p>
                    {o.website && <a href={o.website} target="_blank" rel="noopener noreferrer nofollow" className="text-sm underline decoration-ink-300 underline-offset-4">{o.website.replace(/^https:\/\//, '')}</a>}
                    {waiting[o.id] > 0 && <p className="mt-1 text-sm font-bold text-gold-700">{plural(t.interview.admin.wants, waiting[o.id])}</p>}
                  </div>
                  <OrganizationDecision id={o.id} name={o.name} status="pending" t={t} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={A.openIncidents} action={<Link href="/admin/incidents" className="trazo">{t.common.viewAll}</Link>}>
          {data.open_incidents.length === 0 ? <p className="text-ink-600">{A.noIncidents}</p> : (
            <ul className="space-y-4">
              {data.open_incidents.slice(0, 5).map((i) => (
                <li key={i.id}>
                  <p className="line-clamp-2 text-[15px] text-ink-800">{i.description}</p>
                  <p className="mt-0.5 text-[13px] text-ink-500">{t.status.incident[i.status as keyof typeof t.status.incident]}&nbsp;· {formatRelative(locale, i.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Figures className="mt-6" items={[
        { label: A.users, value: formatNumber(locale, sum(s.users)), hint: Object.entries(s.users ?? {}).filter(([k]) => k !== 'admin').map(([k, v]) => `${v} ${(A.byRoles as Record<string, string>)[k] ?? k}`).join(', '), href: '/admin/users' },
        { label: A.organizations, value: formatNumber(locale, sum(s.organizations)), href: '/admin/organizations' },
        { label: A.challenges, value: formatNumber(locale, sum(s.challenges)), hint: `${s.challenges?.active ?? 0} ${t.status.challenge.active.toLowerCase()}`, href: '/challenges?scope=all' },
        { label: A.applications, value: formatNumber(locale, s.applications), href: '/admin/applications' },
        { label: A.vathVerified, value: formatHours(locale, s.vath_verified), hint: `${formatHours(locale, s.vath_submitted)} ${A.vathSubmitted}`, href: '/admin/vath', accent: true },
        { label: plural(t.nouns.validations, s.validations_pending), value: s.validations_pending, href: '/admin/validations' },
        { label: A.credentialsActive, value: s.credentials_active, hint: s.credentials_revoked > 0 ? `${s.credentials_revoked} ${A.credentialsRevoked.toLowerCase()}` : undefined, href: '/admin/credentials' },
        { label: A.evidence, value: formatNumber(locale, sum(s.evidence)), href: '/admin/evidence' },
      ]} />

      <Card title={A.recentAudit} className="mt-6" action={<Link href="/admin/audit" className="trazo">{t.common.viewAll}</Link>}>
        <ul className="divide-y divide-ink-200">
          {data.recent_audit.slice(0, 8).map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0">
              <p className="text-[15px]"><span className="font-semibold">{l.actor_name ?? '—'}</span>&nbsp;· {auditLabel(t, l.action)}{l.subject_name && l.subject_name !== l.actor_name ? `\u00a0· ${l.subject_name}` : ''}</p>
              <p className="text-[13px] text-ink-500">{formatRelative(locale, l.created_at)}</p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
