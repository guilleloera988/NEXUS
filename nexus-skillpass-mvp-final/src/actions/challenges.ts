'use server';

import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { fdBool, fdJson, fdString, runAction } from '@/lib/server/action';
import { write } from '@/lib/server/backend';
import {
  applySchema, challengeSchema, challengeStatusSchema, decisionSchema, endAssignmentSchema, inviteToChallengeSchema, outcomeSchema,
} from '@/lib/schemas';

export async function saveChallenge(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = '';
  const result = await runAction(async () => {
    const input = challengeSchema.parse(fdJson(fd));
    const saved = await write<{ id: string }>('sp_save_challenge', input);
    id = saved.id;
    const publish = fdString(fd, 'publish');
    if (publish === 'recruiting') await write('sp_set_challenge_status', { challenge_id: id, status: 'recruiting' });
    return { id, message: 'created' };
  });
  // Once saved, always open the challenge (staying on the new-challenge form would create a duplicate draft
  // on the next submit). If publishing was refused, the challenge page says why.
  if (id && !result.ok) {
    const query = new URLSearchParams({ publish_error: result.error ?? 'generic', ...(result.field ? { publish_field: result.field } : {}) });
    redirect(`/challenges/${id}?${query}`);
  }
  if (id) redirect(`/challenges/${id}`);
  return result;
}

export async function setChallengeStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_set_challenge_status', challengeStatusSchema.parse({ challenge_id: fdString(fd, 'challenge_id'), status: fdString(fd, 'status') }));
    return { message: 'saved' };
  });
}

const outcomeFrom = (fd: FormData) => outcomeSchema.parse({
  challenge_id: fdString(fd, 'challenge_id'), useful: fdString(fd, 'useful'), would_hire: fdString(fd, 'would_hire') || null, would_repeat: fdString(fd, 'would_repeat') || null,
  change_note: fdString(fd, 'change_note'), quotable: fdBool(fd, 'quotable'),
});

/** Finishes a challenge and, if the company answered, saves how it went. The answer never holds the closing back. */
export async function finishChallenge(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const answer = fdString(fd, 'useful') ? outcomeFrom(fd) : null;
    await write('sp_set_challenge_status', challengeStatusSchema.parse({ challenge_id: fdString(fd, 'challenge_id'), status: 'completed' }));
    if (!answer) return { message: 'finished' };
    const told = await write('sp_save_challenge_outcome', answer).then(() => true, () => false);
    return { message: told ? 'finishedTold' : 'notSaved' };
  });
}

export async function saveOutcome(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_save_challenge_outcome', outcomeFrom(fd)); return { message: 'saved' }; });
}

export async function applyToChallenge(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_apply', applySchema.parse({
      challenge_id: fdString(fd, 'challenge_id'), motivation: fdString(fd, 'motivation'), availability_note: fdString(fd, 'availability_note'),
    }));
    return { message: 'applicationSent' };
  });
}

export async function withdrawApplication(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_withdraw_application', { application_id: fdString(fd, 'application_id') }); });
}

export async function decideApplication(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = decisionSchema.parse({
      application_id: fdString(fd, 'application_id'), decision: fdString(fd, 'decision'), note: fdString(fd, 'note'),
    });
    await write('sp_decide_application', input);
    return { message: input.decision };
  });
}

export async function endAssignment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_end_assignment', endAssignmentSchema.parse({ assignment_id: fdString(fd, 'assignment_id'), reason: fdString(fd, 'reason') }));
    return { message: 'saved' };
  });
}

export async function inviteToChallenge(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_invite_to_challenge', inviteToChallengeSchema.parse({
      challenge_id: fdString(fd, 'challenge_id'), student_id: fdString(fd, 'student_id'), message: fdString(fd, 'message'),
    }));
    return { message: 'inviteSent' };
  });
}
