import type { Metadata } from 'next';
import { ChallengeForm } from '@/components/challenge-form';
import { Alert, PageHeader } from '@/components/ui/primitives';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { Lookups } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.challenges.newTitle };
}

interface OrgOverview {
  organization: { id: string; kind: string; verification_status: string; industry: string | null; location: string | null };
  can_manage: boolean;
  members: { user_id: string; full_name: string; member_role: string }[];
}

export default async function NewChallengePage() {
  await requireMe();
  const { t } = await getMessages();
  const org = await read<OrgOverview | null>('sp_org_overview');
  if (!org || org.organization.kind !== 'company' || !org.can_manage) {
    return <><PageHeader title={t.challenges.newTitle} /><Alert tone="warning">{t.errors.forbiddenText}</Alert></>;
  }
  const lookups = await read<Lookups>('sp_lookups');
  return (
    <>
      <div className="mx-auto max-w-3xl"><PageHeader title={t.challenges.newTitle} /></div>
      {org.organization.verification_status !== 'verified' && <Alert tone="info" className="mx-auto mb-6 max-w-3xl">{t.challenges.newPending}</Alert>}
      <ChallengeForm organizationId={org.organization.id} organization={org.organization} organizationVerified={org.organization.verification_status === 'verified'} catalog={lookups.competencies}
        supervisors={org.members.filter((m) => ['owner', 'manager', 'supervisor'].includes(m.member_role))} />
    </>
  );
}
