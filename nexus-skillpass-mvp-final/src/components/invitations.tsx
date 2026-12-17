'use client';

import { useActionState } from 'react';
import { LogOut, MailOpen, UserCog } from 'lucide-react';
import { changeMemberRole, leaveOrganization, respondInvitation } from '@/actions/profile';
import { ActionForm, FormFeedback, SubmitButton } from '@/components/ui/form';
import { Dialog } from '@/components/ui/interactive';
import { IDLE } from '@/lib/action-state';
import { formatRelative } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { PendingInvitation } from '@/lib/types';

/** Organization invitations waiting for the person's answer (security review R-1: nothing is joined silently). */
export function InvitationsPanel({ invitations, context }: { invitations: PendingInvitation[]; context: 'onboarding' | 'dashboard' }) {
  const { t } = useI18n();
  const I = t.invitations;
  return (
    <section aria-labelledby="invitations-title" className="mb-6 rounded-2xl border border-gold-300 bg-gold-50 p-5">
      <div className="flex items-start gap-3">
        <MailOpen className="mt-0.5 size-5 shrink-0 text-gold-700" aria-hidden />
        <div>
          <h2 id="invitations-title" className="font-bold">{invitations.length === 1 ? I.titleOne : I.titleMany}</h2>
          <p className="mt-0.5 text-sm text-ink-700">{context === 'onboarding' ? I.introOnboarding : I.introDashboard}</p>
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
  const [state, action] = useActionState(respondInvitation, IDLE);
  const role = t.enums.memberRole[i.member_role as keyof typeof t.enums.memberRole] ?? i.member_role;
  return (
    <li className="rounded-xl border border-ink-200 bg-white p-4">
      <p className="font-semibold">{i.organization_name}</p>
      <p className="mt-0.5 text-sm text-ink-600">
        {i.invited_by ? fmt(I.invitedBy, { inviter: i.invited_by, role }) : fmt(I.invitedAs, { role })} · {formatRelative(locale, i.created_at)}
      </p>
      {!i.can_accept && <p className="mt-2 text-sm text-warning-700">{i.organization_kind === 'university' ? I.alreadyUniversity : I.alreadyCompany}</p>}
      <form action={action} className="mt-3 flex flex-wrap gap-2">
        <input type="hidden" name="invitation_id" value={i.id} />
        {i.can_accept && <SubmitButton name="accept" value="1" className="btn-primary btn-sm" pendingLabel={I.accepting}>{I.accept}</SubmitButton>}
        <SubmitButton name="accept" value="0" className="btn-outline btn-sm">{I.decline}</SubmitButton>
      </form>
      <FormFeedback state={state} t={t} success={state.message === 'declined' ? I.declined : I.accepted} />
    </li>
  );
}

/** Lets a member leave on their own; the database refuses the last owner and active supervisors. */
export function LeaveOrganizationButton({ organizationId, organizationName }: { organizationId: string; organizationName: string }) {
  const { t } = useI18n();
  const O = t.organization;
  return (
    <Dialog trigger={<><LogOut className="size-4" aria-hidden /> {O.leave}</>} title={fmt(O.leaveTitle, { organization: organizationName })} triggerClassName="btn-ghost btn-sm text-danger-700">
      <div className="p-5">
        <p className="text-sm text-ink-700">{O.leaveText}</p>
        <ActionForm action={leaveOrganization} className="mt-4">
          <input type="hidden" name="organization_id" value={organizationId} />
          <SubmitButton className="btn-danger">{O.leaveConfirm}</SubmitButton>
        </ActionForm>
      </div>
    </Dialog>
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
      <p className="text-sm text-ink-700">{fmt(O.currentRole, { role: roleName(member.member_role) })}</p>
      <ActionForm action={changeMemberRole} className="mt-4 space-y-4" success={O.roleChanged}>
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="user_id" value={member.user_id} />
        <fieldset>
          <legend className="label">{O.newRole}</legend>
          <div className="grid gap-2">
            {roles.map((role) => (
              <label key={role} className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 p-3 transition hover:border-ink-400 has-[:checked]:border-ink-950 has-[:checked]:bg-ink-50">
                <input type="radio" name="member_role" value={role} required className="mt-1 accent-ink-950" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold">{roleName(role)}</span>
                  <span className="mt-0.5 block text-xs text-ink-600">{help[role]}</span>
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
