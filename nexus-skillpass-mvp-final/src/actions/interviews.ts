'use server';

import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { interviewDecisionSchema, interviewResultSchema, interviewSchema } from '@/lib/schemas';
import { fdString, runAction } from '@/lib/server/action';
import { requireSession, write } from '@/lib/server/backend';
import { LIMITS, limitAttempts } from '@/lib/server/rate-limit';

/** A company asks to interview a student: from the page of a credential (`code`) or from their profile (`student_id`). */
export async function requestInterview(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const code = fdString(fd, 'code');
  const result = await runAction(async () => {
    const input = interviewSchema.parse({
      ...(code ? { code } : { student_id: fdString(fd, 'student_id') }), kind: fdString(fd, 'kind'), position: fdString(fd, 'position'), message: fdString(fd, 'message'),
    });
    await limitAttempts([{ rule: LIMITS.interview, id: (await requireSession()).userId }]);
    const { status } = await write<{ status: string }>('sp_request_interview', input);
    return { message: status };
  });
  // The public page has done its part: what follows is among the company's interviews.
  if (result.ok && code) redirect(`/interviews?asked=${result.message}`);
  return result;
}

export async function decideInterview(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = interviewDecisionSchema.parse({ interview_id: fdString(fd, 'interview_id'), decision: fdString(fd, 'decision'), note: fdString(fd, 'note') });
    await write('sp_decide_interview', input);
    return { message: input.decision };
  });
}

export async function withdrawInterview(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_withdraw_interview', { interview_id: fdString(fd, 'interview_id') }); });
}

export async function saveInterviewResult(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_save_interview_result', interviewResultSchema.parse({ interview_id: fdString(fd, 'interview_id'), result: fdString(fd, 'result') }));
  });
}
