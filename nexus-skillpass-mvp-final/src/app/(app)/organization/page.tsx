import type { Metadata } from 'next';
import { Building2, MailOpen } from 'lucide-react';
import { removeMember, revokeInvitation } from '@/actions/profile';
import { LeaveOrganizationButton, MemberRoleButton } from '@/components/invitations';
import { InviteMemberForm, OrganizationForm } from '@/components/profile-client';
import { QrCode } from '@/components/qr-code';
import { JoinLinkSettings } from '@/components/university-join-link';
import { UniversityDomainsForm } from '@/components/university-membership';
import { SubmitButton } from '@/components/ui/form';
import { CopyButton, WhatsAppLink } from '@/components/ui/interactive';
import { Alert, Avatar, DefinitionList, EmptyState, HexIcon, PageHeader, SettingsSection, StatusBadge } from '@/components/ui/primitives';
import { ConfirmForm, QuickForm } from '@/components/ui/quick-form';
import { DOT, formatDate, formatRelative } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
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
  const status = org.verification_status === 'verified' ? 'verified' : org.verification_status === 'rejected' ? 'rejected' : 'pending';
  const canLeave = data.my_role && (data.my_role !== 'owner' || data.members.filter((m) => m.member_role === 'owner').length > 1);
  return (
    <>
      <PageHeader kicker={O.title} title={org.name} actions={<StatusBadge status={status} label={t.status.organization[org.verification_status]} />} />
      {org.verification_status !== 'verified' && <Alert tone="info" className="mb-8">{org.kind === 'company' ? t.dashboard.company.next.pending.text : t.dashboard.university.pending}</Alert>}

      {joinLink && (
        <SettingsSection id="join-link" title={J.title} text={J.text}>
          <div className="card card-pad">
            {!joinLink.verified ? <p className="text-ink-700">{J.notVerified}</p> : joinLink.link && joinUrl ? (
              <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="break-all font-mono text-[15px] text-ink-900" data-testid="join-link-url">{joinUrl}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <WhatsAppLink text={fmt(J.whatsapp, { university: org.name, url: joinUrl })} label={J.shareWhatsApp} className="btn-primary" />
                    <CopyButton value={joinUrl} label={J.copy} className="btn-outline" />
                  </div>
                  {joinLink.link.expired && <Alert tone="warning" className="mt-4">{fmt(J.expired, { date: formatDate(locale, joinLink.link.expires_at, 'long') })}</Alert>}
                  <p className="mt-4 text-[15px] text-ink-600">
                    {joinLink.joined > 0 ? plural(J.joined, joinLink.joined) : J.joinedNone} {!joinLink.link.expired && fmt(J.expires, { date: formatDate(locale, joinLink.link.expires_at, 'long') })} {joinLink.link.auto_approve ? J.statusAuto : J.statusManual}
                  </p>
                </div>
                <QrCode value={joinUrl} size={168} label={fmt(J.qr, { university: org.name })} className="ring-1 ring-ink-200" />
              </div>
            ) : <p className="mb-4 text-ink-700">{J.none}</p>}
            {joinLink.verified && (joinLink.can_manage
              ? <JoinLinkSettings organizationId={org.id} link={joinLink.link ? { auto_approve: joinLink.link.auto_approve } : null} />
              : <p className="mt-3 text-sm text-ink-600">{J.staffOnly}</p>)}
          </div>
        </SettingsSection>
      )}

      <SettingsSection id="equipo" title={O.members} text={org.kind === 'company' ? O.membersTextCompany : O.membersTextUniversity} action={canLeave ? <LeaveOrganizationButton organizationId={org.id} organizationName={org.name} /> : undefined}>
        <div className="card">
          <ul className="divide-y divide-ink-200">
            {data.members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                <Avatar name={m.full_name} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-semibold leading-snug">{m.full_name}</p>
                  <p className="text-sm text-ink-600">{[t.enums.memberRole[m.member_role as keyof typeof t.enums.memberRole], m.headline].filter(Boolean).join(DOT)}</p>
                </div>
                {canChange(m) && (
                  <div className="flex items-center gap-1 max-sm:-ml-3 max-sm:pl-15">
                    {roleOptions(m).length > 0 && <MemberRoleButton organizationId={org.id} member={m} roles={roleOptions(m)} />}
                    <ConfirmForm action={removeMember} values={{ organization_id: org.id, user_id: m.user_id }} notice={fmt(O.memberRemoved, { name: m.full_name, organization: org.name })}
                      title={fmt(O.removeMemberTitle, { name: m.full_name })} text={fmt(O.removeMemberText, { organization: org.name })} confirm={O.removeMember}
                      trigger={O.removeMember} triggerLabel={fmt(O.removeMemberTitle, { name: m.full_name })} />
                  </div>
                )}
              </li>
            ))}
            {data.can_manage && data.invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                <HexIcon tone="neutral" className="h-11"><MailOpen className="size-4.5" /></HexIcon>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-all font-semibold leading-snug">{i.email}</p>
                  <p className="text-sm text-ink-600">{fmt(O.invitedAs, { role: t.enums.memberRole[i.member_role as keyof typeof t.enums.memberRole].toLowerCase(), when: formatRelative(locale, i.created_at) })}</p>
                </div>
                <QuickForm action={revokeInvitation} values={{ invitation_id: i.id }} notice={O.inviteRevoked}><SubmitButton className="btn-ghost btn-sm">{O.revoke}</SubmitButton></QuickForm>
              </li>
            ))}
          </ul>
          {data.can_manage && <div className="border-t border-ink-200 p-5 sm:p-6"><InviteMemberForm organizationId={org.id} kind={org.kind} /></div>}
        </div>
      </SettingsSection>

      {org.kind === 'university' && data.can_manage && Array.isArray(org.student_email_domains) && (
        <SettingsSection id="dominios" title={O.domainsTitle} text={O.domainsText}>
          <div className="card card-pad"><UniversityDomainsForm organizationId={org.id} domains={org.student_email_domains} /></div>
        </SettingsSection>
      )}

      <SettingsSection id="datos" title={O.details} text={O.subtitle}>
        <div className="card card-pad">
          {data.can_manage ? <OrganizationForm org={org} /> : (
            <DefinitionList items={[
              { label: t.onboarding.company.industry, value: org.industry ? t.enums.industries[org.industry as keyof typeof t.enums.industries] ?? org.industry : '—' },
              { label: t.onboarding.company.location, value: org.location || '—' },
              { label: t.onboarding.company.website, value: org.website || '—' },
              { label: t.common.description, value: org.description || '—' },
            ]} />
          )}
        </div>
      </SettingsSection>
    </>
  );
}
