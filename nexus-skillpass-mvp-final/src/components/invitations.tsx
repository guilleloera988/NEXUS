'use client';

import { LogOut, MailOpen, UserCog } from 'lucide-react';
import { changeMemberRole, leaveOrganization, respondInvitation } from '@/actions/profile';
import { ActionForm, FormFeedback, SubmitButton, useFormAction } from '@/components/ui/form';
import { Dialog } from '@/components/ui/interactive';
import { HexIcon } from '@/components/ui/primitives';
import { ConfirmForm } from '@/components/ui/quick-form';
import { formatRelative } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { PendingInvitation } from '@/lib/types';

/** Organization invitations waiting for the person's answer (security review R-1: nothing is joined silently). */
export function InvitationsPanel({ invitations, context }: { invitations: PendingInvitation[]; context: 'onboarding' | 'dashboard' }) {
  const { t } = useI18n();
  const I = t.invitations;
  return (
    <section aria-labelledby="invitations-title" className="mb-6 rounded-[8px] border border-gold-400 bg-gold-50 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <HexIcon tone="gold" className="h-12"><MailOpen className="size-5" /></HexIcon>
        <div>
          <h2 id="invitations-title" className="text-xl font-bold">{invitations.length === 1 ? I.titleOne : I.titleMany}</h2>
          <p className="mt-0.5 text-ink-700">{context === 'onboarding' ? I.introOnboarding : I.introDashboard}</p>
        </div>
      </div>
      <ul className="mt-4 space-y-3">
        {invitations.map((i) => <InvitationItem key={i.id} invitation={i} />)}
      </ul>
    </section>
  );
}

function InvitationItem({ invitation: i }: { invitation: PendingInvitation }) {
  const { t, locale } = useI18n();
  const I = t.invitations;
  // The answered invitation leaves the list with the answer, so the confirmation goes above the page.
  const [state, form] = useFormAction(respondInvitation, (s) => (s.message === 'declined' ? I.declined : I.accepted));
  const role = t.enums.memberRole[i.member_role as keyof typeof t.enums.memberRole] ?? i.member_role;
  return (
    <li className="card p-4 sm:p-5">
      <p className="font-display text-lg font-bold">{i.organization_name}</p>
      <p className="mt-0.5 text-[15px] text-ink-700">
        {i.invited_by ? fmt(I.invitedBy, { inviter: i.invited_by, role }) : fmt(I.invitedAs, { role })}&nbsp;· {formatRelative(locale, i.created_at)}
      </p>
      {!i.can_accept && <p className="mt-2 text-sm text-warning-700">{i.organization_kind === 'university' ? I.alreadyUniversity : I.alreadyCompany}</p>}
      <form {...form} className="mt-3 flex flex-wrap gap-2">
        <input type="hidden" name="invitation_id" value={i.id} />
        {i.can_accept && <SubmitButton name="accept" value="1" className="btn-primary" pendingLabel={I.accepting}>{I.accept}</SubmitButton>}
        <SubmitButton name="accept" value="0" className="btn-outline">{I.decline}</SubmitButton>
      </form>
      <FormFeedback state={state} t={t} />
    </li>
  );
}

/** Lets a member leave on their own; the database refuses the last owner and active supervisors. */
export function LeaveOrganizationButton({ organizationId, organizationName }: { organizationId: string; organizationName: string }) {
  const { t } = useI18n();
  const O = t.organization;
  return (
    <ConfirmForm action={leaveOrganization} values={{ organization_id: organizationId }} notice={fmt(O.left, { organization: organizationName })}
      trigger={<><LogOut className="size-4" aria-hidden /> {O.leave}</>} title={fmt(O.leaveTitle, { organization: organizationName })} text={O.leaveText} confirm={O.leaveConfirm} />
  );
}

/**
 * Lets an owner or manager give another member a new role (security review R-2). The page offers only the roles the
 * caller may give; the database repeats every rule (owners only by owners, never one's own role, never the last owner).
 */
export function MemberRoleButton({ organizationId, member, roles }: {
  organizationId: string; member: { user_id: string; full_name: string; member_role: string }; roles: readonly string[];
}) {
  const { t } = useI18n();
  const O = t.organization;
  const roleName = (role: string) => (t.enums.memberRole as Record<string, string>)[role] ?? role;
  const help = O.roleHelp as Record<string, string>;
  return (
    <Dialog trigger={<><UserCog className="size-4" aria-hidden /><span aria-hidden>{O.changeRole}</span><span className="sr-only">{fmt(O.changeRoleOf, { name: member.full_name })}</span></>}
      title={fmt(O.changeRoleTitle, { name: member.full_name })} triggerClassName="btn-ghost btn-sm">
      <p className="text-ink-700">{fmt(O.currentRole, { role: roleName(member.member_role) })}</p>
      <ActionForm action={changeMemberRole} className="mt-4 space-y-4" success={O.roleChanged}>
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="user_id" value={member.user_id} />
        <fieldset>
          <legend className="label">{O.newRole}</legend>
          <div className="grid gap-2">
            {roles.map((role) => (
              <label key={role} className="flex cursor-pointer items-start gap-3 rounded-[6px] border border-ink-200 p-4 transition hover:border-ink-400 has-[:checked]:border-ink-950 has-[:checked]:bg-gold-50">
                <input type="radio" name="member_role" value={role} required className="mt-1 accent-ink-950" />
                <span className="min-w-0">
                  <span className="block font-bold">{roleName(role)}</span>
                  <span className="mt-0.5 block text-sm text-ink-600">{help[role]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <SubmitButton className="btn-dark" pendingLabel={t.common.saving}>{O.saveRole}</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
