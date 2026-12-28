'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { JOIN_COOKIE, isJoinToken } from '@/lib/join-link';
import { fdAll, fdBool, fdString, runAction } from '@/lib/server/action';
import { getMe, getSession, publicRead, write } from '@/lib/server/backend';
import { AppError } from '@/lib/server/errors';
import {
  incidentSchema, inviteSchema, memberRoleSchema, organizationOnboardingSchema, organizationSchema, privacySchema, staffProfileSchema, studentProfileSchema,
} from '@/lib/schemas';
import type { PublicJoinLink } from '@/lib/types';

const lines = (value: string) => value.split(/\r?\n|,/).map((v) => v.trim()).filter(Boolean);

function studentInput(fd: FormData) {
  return studentProfileSchema.parse({
    full_name: fdString(fd, 'full_name'), headline: fdString(fd, 'headline'), bio: fdString(fd, 'bio'), location: fdString(fd, 'location'),
    university_id: fdString(fd, 'university_id'), career: fdString(fd, 'career'), semester: fdString(fd, 'semester'),
    interests: fdAll(fd, 'interests'), skill_ids: fdAll(fd, 'skill_ids'), availability: fdString(fd, 'availability') || 'part_time',
    hours_per_week: fdString(fd, 'hours_per_week'), open_to_opportunities: fdBool(fd, 'open_to_opportunities'),
  });
}

/**
 * A student who signed up from a university's link joins through it when finishing the profile, unless they chose
 * another university. If the link stopped working in the meantime, what follows leaves the usual request.
 */
async function joinFromSignupLink(token: string, chosen: string | null | undefined, demoId: string | null) {
  if (!isJoinToken(token) || !chosen) return;
  const link = await publicRead<PublicJoinLink>('sp_public_join_link', { token }, demoId).catch(() => null);
  if (link?.university.id !== chosen) return;
  try {
    await write('sp_join_university', { token });
  } catch (error) {
    if (!(error instanceof AppError) || error.key !== 'join_link_invalid') throw error;
  }
  const jar = await cookies();
  if (jar.has(JOIN_COOKIE)) jar.delete(JOIN_COOKIE);
}

export async function completeOnboarding(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const me = await getMe();
    if (!me) throw new AppError('auth_required', 401);
    const role = me.profile.role;
    if (role === 'student') {
      const input = studentInput(fd);
      await joinFromSignupLink(fdString(fd, 'join'), input.university_id, me.mode === 'demo' ? me.demoId : null);
      await write('sp_complete_onboarding', input);
    } else if ((role === 'company' || role === 'university') && me.memberships.length === 0) {
      const input = organizationOnboardingSchema.parse({
        full_name: fdString(fd, 'full_name'), headline: fdString(fd, 'headline'), organization_name: fdString(fd, 'organization_name'),
        industry: fdString(fd, 'industry'), size: fdString(fd, 'size'), location: fdString(fd, 'location'), website: fdString(fd, 'website'),
        description: fdString(fd, 'description'), needs: fdString(fd, 'needs'), campus: fdString(fd, 'campus'), programs: lines(fdString(fd, 'programs')),
      });
      // Companies must give their website (sp_complete_onboarding checks it as well); universities may leave it empty.
      if (role === 'company' && !input.website) throw new AppError('field_required', 400, 'website');
      await write('sp_complete_onboarding', input);
    } else {
      await write('sp_complete_onboarding', staffProfileSchema.parse({ full_name: fdString(fd, 'full_name'), headline: fdString(fd, 'headline') }));
    }
  });
  if (!result.ok) return result;
  // Whoever came for a challenge goes back to it to apply, and a company that came for somebody's credential, to ask for the
  // interview; everybody else starts at home.
  const session = await getSession();
  const from = session?.mode === 'supabase' ? session : null;
  redirect(from?.challengeId ? `/challenges/${from.challengeId}` : from?.credentialCode ? `/entrevista/${from.credentialCode}` : '/dashboard');
}

export async function updateProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const me = await getMe();
    if (!me) throw new AppError('auth_required', 401);
    if (me.profile.role === 'student') {
      const input = studentInput(fd);
      await write('sp_update_profile', { ...input, open_to_opportunities: me.profile.open_to_opportunities });
    } else {
      await write('sp_update_profile', staffProfileSchema.parse({ full_name: fdString(fd, 'full_name'), headline: fdString(fd, 'headline'), bio: fdString(fd, 'bio') }));
    }
    return { message: 'saved' };
  });
}

export async function updatePrivacy(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_update_privacy', privacySchema.parse({
      skillpass_public: fdBool(fd, 'skillpass_public'), open_to_opportunities: fdBool(fd, 'open_to_opportunities'),
      public_show_university: fdBool(fd, 'public_show_university'), public_show_career: fdBool(fd, 'public_show_career'), interviews_open: fdBool(fd, 'interviews_open'),
      challenge_alerts: fdBool(fd, 'challenge_alerts'),
    }));
    return { message: 'saved' };
  });
}

export async function setCredentialVerification(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_set_credential_verification', { credential_id: fdString(fd, 'credential_id'), enabled: fdBool(fd, 'enabled') });
  });
}

export async function updateOrganization(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = organizationSchema.parse({
      organization_id: fdString(fd, 'organization_id'), name: fdString(fd, 'name'), industry: fdString(fd, 'industry'), size: fdString(fd, 'size'),
      location: fdString(fd, 'location'), website: fdString(fd, 'website'), description: fdString(fd, 'description'), needs: fdString(fd, 'needs'),
      campus: fdString(fd, 'campus'), programs: lines(fdString(fd, 'programs')),
    });
    // Companies keep their website (sp_update_organization checks it as well).
    const me = await getMe();
    const kind = me?.memberships.find((m) => m.organization_id === input.organization_id)?.organization.kind;
    if (kind === 'company' && !input.website) throw new AppError('field_required', 400, 'website');
    await write('sp_update_organization', input);
    return { message: 'saved' };
  });
}

export async function inviteMember(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    // Always a pending invitation: the person joins only by accepting it (see SECURITY.md §6, H-1 and R-1).
    await write('sp_invite_member', inviteSchema.parse({
      organization_id: fdString(fd, 'organization_id'), email: fdString(fd, 'email'), member_role: fdString(fd, 'member_role'),
    }));
    return { message: 'invited' };
  });
}

export async function respondInvitation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const accept = fdString(fd, 'accept') === '1';
    await write('sp_respond_invitation', { invitation_id: fdString(fd, 'invitation_id'), accept });
    return { message: accept ? 'accepted' : 'declined' };
  });
}

/** Owners and managers change a member's role (security review R-2); the database applies the owner rules. */
export async function changeMemberRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_set_member_role', memberRoleSchema.parse({
      organization_id: fdString(fd, 'organization_id'), user_id: fdString(fd, 'user_id'), member_role: fdString(fd, 'member_role'),
    }));
    return { message: 'role_changed' };
  });
}

export async function leaveOrganization(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_leave_organization', { organization_id: fdString(fd, 'organization_id') });
    return { message: 'left' };
  });
}

/** Freezes the student's verified hours into a verifiable certificate and opens it. */
export async function issueHourCertificate(): Promise<ActionState> {
  const result = await runAction(async () => {
    const issued = await write<{ code: string }>('sp_issue_hour_certificate', {});
    return { id: issued.code };
  });
  if (result.ok && result.id) {
    const me = await getMe();
    redirect(`/verify/${result.id}${me?.mode === 'demo' && me.demoId ? `?demo=${me.demoId}` : ''}`);
  }
  return result;
}

export async function setUniversityHoursGoal(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_set_university_hours_goal', { organization_id: fdString(fd, 'organization_id'), hours_goal: fdString(fd, 'hours_goal') });
    return { message: 'saved' };
  });
}

export async function revokeInvitation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_revoke_invitation', { invitation_id: fdString(fd, 'invitation_id') }); });
}

export async function removeMember(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_remove_member', { organization_id: fdString(fd, 'organization_id'), user_id: fdString(fd, 'user_id') }); });
}

export async function markNotificationsRead(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const ids = fdAll(fd, 'id');
    await write('sp_mark_notifications_read', ids.length ? { ids } : { all: true });
  });
}

export async function reportIncident(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_report_incident', incidentSchema.parse({
      entity_type: fdString(fd, 'entity_type') || 'other', entity_id: fdString(fd, 'entity_id'), category: fdString(fd, 'category'), description: fdString(fd, 'description'),
    }));
    return { message: 'done' };
  });
}
