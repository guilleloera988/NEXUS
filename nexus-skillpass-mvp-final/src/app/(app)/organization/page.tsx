import type { Metadata } from 'next';
import { Building2, QrCode as QrIcon, X } from 'lucide-react';
import { removeMember, revokeInvitation } from '@/actions/profile';
import { LeaveOrganizationButton, MemberRoleButton } from '@/components/invitations';
import { InviteMemberForm, OrganizationForm } from '@/components/profile-client';
import { QrCode } from '@/components/qr-code';
import { JoinLinkSettings } from '@/components/university-join-link';
import { UniversityDomainsForm } from '@/components/university-membership';
import { SubmitButton } from '@/components/ui/form';
import { CopyButton } from '@/components/ui/interactive';
import { Alert, Avatar, Badge, Card, DefinitionList, EmptyState, PageHeader, StatusBadge } from '@/components/ui/primitives';
import { ConfirmForm, QuickForm } from '@/components/ui/quick-form';
import { formatDate, formatRelative } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { publicUrl } from '@/lib/server/urls';
import type { UniversityJoinLink } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.organization.title };
}

interface Overview {
  organization: { id: string; kind: string; name: string; industry: string; size: string; location: string; website: string; description: string; needs: string; campus: string; programs: string[]; verification_status: 'pending' | 'verified' | 'rejected'; is_demo: boolean;
    /** Absent on databases without migration 20261103000001. */
    student_email_domains?: string[] };
  my_role: string | null;
  can_manage: boolean;
  members: { user_id: string; member_role: string; full_name: string; headline: string; role: string }[];
  invitations: { id: string; email: string; member_role: string; created_at: string }[];
}

export default async function OrganizationPage() {
  const me = await requireMe();
  const { t, locale } = await getMessages();
  const O = t.organization;
  const data = await read<Overview | null>('sp_org_overview');
  if (!data) return <><PageHeader title={O.title} /><EmptyState icon={<Building2 className="size-6" />} title={O.none} /></>;
  const org = data.organization;
  // Databases without migration 20261203000001 have no sign-up link: the card is left out.
  const joinLink = org.kind === 'university'
    ? await read<UniversityJoinLink | null>('sp_university_join_link', { organization_id: org.id }).catch(() => null)
    : null;
  const joinUrl = joinLink?.link ? await publicUrl(`/join/${joinLink.link.token}`, me.mode === 'demo' ? me.demoId : null) : null;
  const J = t.joinLink;
  // Role changes (R-2): owners and managers change other members; only an owner (or AINDEV) names or changes an owner.
  const ownerPowers = data.my_role === 'owner' || me.profile.role === 'admin';
  const kindRoles = org.kind === 'company' ? ['owner', 'manager', 'supervisor'] : org.kind === 'university' ? ['owner', 'manager', 'staff'] : [];
  const canChange = (m: Overview['members'][number]) => data.can_manage && m.user_id !== me.profile.id && (m.member_role !== 'owner' || ownerPowers);
  const roleOptions = (m: Overview['members'][number]) => kindRoles.filter((r) => r !== m.member_role && (r !== 'owner' || ownerPowers));
  return (
    <>
      <PageHeader kicker={t.roles[me.profile.role]} title={org.name} subtitle={O.subtitle}
        actions={<StatusBadge status={org.verification_status === 'verified' ? 'verified' : org.verification_status === 'rejected' ? 'rejected' : 'pending'} label={t.status.organization[org.verification_status]} />} />
      {org.verification_status !== 'verified' && <Alert tone="warning" className="mb-5">{org.kind === 'company' ? t.dashboard.company.pendingVerification : t.dashboard.university.pending}</Alert>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title={O.details} className="lg:col-span-2">
          {data.can_manage ? <OrganizationForm org={org} /> : (
            <DefinitionList items={[
              { label: t.onboarding.company.industry, value: org.industry ? t.enums.industries[org.industry as keyof typeof t.enums.industries] ?? org.industry : '—' },
              { label: t.onboarding.company.location, value: org.location || '—' },
              { label: t.onboarding.company.website, value: org.website || '—' },
              { label: t.common.description, value: org.description || '—' },
            ]} />
          )}
        </Card>
        <div className="space-y-6">
          {joinLink && (
            <Card id="join-link" title={<span className="inline-flex items-center gap-2"><QrIcon className="size-4 text-gold-700" aria-hidden /> {J.title}</span>}>
              <p className="text-sm text-ink-600">{J.text}</p>
              {!joinLink.verified ? <Alert tone="warning" className="mt-3">{J.notVerified}</Alert> : (
                <div className="mt-4 space-y-4">
                  {joinLink.link && joinUrl ? (
                    <>
                      <p className="break-all rounded-lg bg-ink-50 px-3 py-2 font-mono text-xs text-ink-800" data-testid="join-link-url">{joinUrl}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <CopyButton value={joinUrl} label={J.copy} />
                        <Badge tone={joinLink.link.auto_approve ? 'success' : 'neutral'}>{joinLink.link.auto_approve ? J.statusAuto : J.statusManual}</Badge>
                      </div>
                      <QrCode value={joinUrl} size={168} label={fmt(J.qr, { university: org.name })} className="ring-1 ring-ink-200" />
                      {joinLink.link.expired
                        ? <Alert tone="warning">{fmt(J.expired, { date: formatDate(locale, joinLink.link.expires_at, 'long') })}</Alert>
                        : <p className="text-xs text-ink-500">{fmt(J.expires, { date: formatDate(locale, joinLink.link.expires_at, 'long') })}</p>}
                    </>
                  ) : <p className="text-sm text-ink-500">{J.none}</p>}
                  <p className="text-xs text-ink-500">{fmt(J.joined, { n: joinLink.joined })}</p>
                  {joinLink.can_manage
                    ? <JoinLinkSettings organizationId={org.id} link={joinLink.link ? { auto_approve: joinLink.link.auto_approve } : null} />
                    : <p className="text-xs text-ink-500">{J.staffOnly}</p>}
                </div>
              )}
            </Card>
          )}
          {org.kind === 'university' && data.can_manage && Array.isArray(org.student_email_domains) && (
            <Card title={O.domainsTitle}>
              <UniversityDomainsForm organizationId={org.id} domains={org.student_email_domains} />
            </Card>
          )}
          <Card title={O.members} action={data.my_role && (data.my_role !== 'owner' || data.members.filter((m) => m.member_role === 'owner').length > 1)
            ? <LeaveOrganizationButton organizationId={org.id} organizationName={org.name} /> : undefined}>
            <ul className="space-y-3">
              {data.members.map((m) => (
                <li key={m.user_id} className="flex items-start gap-3">
                  <Avatar name={m.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.full_name}</p>
                    <p className="truncate text-xs text-ink-500">{m.headline || t.roles[m.role as keyof typeof t.roles]}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Badge tone="neutral">{t.enums.memberRole[m.member_role as keyof typeof t.enums.memberRole]}</Badge>
                      {canChange(m) && roleOptions(m).length > 0 && <MemberRoleButton organizationId={org.id} member={m} roles={roleOptions(m)} />}
                    </div>
                  </div>
                  {canChange(m) && (
                    <ConfirmForm action={removeMember} values={{ organization_id: org.id, user_id: m.user_id }} notice={fmt(O.memberRemoved, { name: m.full_name, organization: org.name })}
                      title={fmt(O.removeMemberTitle, { name: m.full_name })} text={fmt(O.removeMemberText, { organization: org.name })} confirm={O.removeMember}
                      trigger={<X className="size-4" aria-hidden />} triggerLabel={fmt(O.removeMemberTitle, { name: m.full_name })} />
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {data.can_manage && (
            <Card title={O.invite}>
              <InviteMemberForm organizationId={org.id} kind={org.kind} />
              {data.invitations.length > 0 && (
                <div className="mt-5 border-t border-ink-100 pt-4">
                  <p className="mb-2 text-sm font-semibold">{O.pendingInvites}</p>
                  <ul className="space-y-2">
                    {data.invitations.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{i.email} <span className="text-xs text-ink-500">· {t.enums.memberRole[i.member_role as keyof typeof t.enums.memberRole]} · {formatRelative(locale, i.created_at)}</span></span>
                        <QuickForm action={revokeInvitation} values={{ invitation_id: i.id }} notice={O.inviteRevoked}><SubmitButton className="btn-ghost btn-sm">{O.revoke}</SubmitButton></QuickForm>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
