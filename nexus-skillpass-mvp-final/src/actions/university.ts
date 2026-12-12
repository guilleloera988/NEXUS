'use server';

import type { ActionState } from '@/lib/action-state';
import { cookies } from 'next/headers';
import { JOIN_COOKIE, isJoinToken } from '@/lib/join-link';
import { fdBool, fdString, runAction } from '@/lib/server/action';
import { write } from '@/lib/server/backend';
import { AppError } from '@/lib/server/errors';
import { universityDecisionSchema, universityDomainsSchema } from '@/lib/schemas';

/** Approve or reject a student's request to be linked to the university, or remove a linked student. */
export async function decideUniversityRequest(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = universityDecisionSchema.parse({
      organization_id: fdString(fd, 'organization_id'), student_id: fdString(fd, 'student_id'), decision: fdString(fd, 'decision'),
    });
    await write('sp_decide_university_request', input);
    return { message: input.decision };
  });
}

/** Student e-mail domains, one per line (commas and spaces also separate them). */
export async function setUniversityDomains(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const domains = fdString(fd, 'student_email_domains').split(/[\s,;]+/).map((v) => v.trim()).filter(Boolean);
    const input = universityDomainsSchema.parse({ organization_id: fdString(fd, 'organization_id'), student_email_domains: domains });
    const result = await write<{ verified: number }>('sp_set_university_domains', input);
    return { message: 'saved', data: { verified: result.verified ?? 0 } };
  });
}

const JOIN_LINK_DAYS = [7, 30, 90];

/** Creates, changes (save), replaces (rotate) or turns off (disable) the university's student sign-up link. */
export async function setJoinLink(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const action = fdString(fd, 'action');
    if (action !== 'save' && action !== 'rotate' && action !== 'disable') throw new AppError('invalid_field', 400, 'action');
    const payload: Record<string, unknown> = { organization_id: fdString(fd, 'organization_id'), action };
    if (action === 'save') {
      const days = Number(fdString(fd, 'days') || 30);
      if (!JOIN_LINK_DAYS.includes(days)) throw new AppError('invalid_field', 400, 'days');
      payload.days = days;
      payload.auto_approve = fdBool(fd, 'auto_approve');
    }
    await write('sp_set_university_join_link', payload);
    return { message: action };
  });
}

/** The signed-in student joins the university of a sign-up link. */
export async function joinUniversity(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const token = fdString(fd, 'token');
    if (!isJoinToken(token)) throw new AppError('join_link_invalid', 400);
    const result = await write<{ status: string; university: string }>('sp_join_university', { token });
    const jar = await cookies();
    if (jar.has(JOIN_COOKIE)) jar.delete(JOIN_COOKIE); // the link has done its job
    return { message: result.status, data: { university: result.university } };
    // No refresh: the page would swap the result for "you already belong"; "Continue" moves on anyway.
  }, { revalidate: false });
}
