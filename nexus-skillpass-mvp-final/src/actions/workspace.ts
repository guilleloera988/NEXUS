'use server';

import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { fdAll, fdBool, fdString, runAction } from '@/lib/server/action';
import { LIMITS, limitAttempts } from '@/lib/server/rate-limit';
import { requireSession, write } from '@/lib/server/backend';
import { AppError } from '@/lib/server/errors';
import { removeEvidenceFile, storeEvidenceFile } from '@/lib/server/storage';
import { fileEvidenceSchema, linkEvidenceSchema, progressSchema, submitSchema, taskSchema, taskStatusSchema, vathSchema } from '@/lib/schemas';
import { headline } from '@/lib/format';
import { NEW_TASK } from '@/lib/progress';

export async function saveTask(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_save_task', taskSchema.parse({
      id: fdString(fd, 'id'), challenge_id: fdString(fd, 'challenge_id'), title: fdString(fd, 'title'), description: fdString(fd, 'description'),
      status: fdString(fd, 'status') || 'todo', assignee_id: fdString(fd, 'assignee_id'), deliverable_id: fdString(fd, 'deliverable_id'), due_date: fdString(fd, 'due_date'),
    }));
    return { message: 'saved' };
  });
}

export async function setTaskStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_set_task_status', taskStatusSchema.parse({ task_id: fdString(fd, 'task_id'), status: fdString(fd, 'status') }));
  });
}

export async function deleteTask(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_delete_task', { task_id: fdString(fd, 'task_id') }); });
}

/** Sends everything that is still a draft. What cannot be sent now waits with the other drafts: it is already saved. */
const sendDrafts = (challenge_id: string) => write('sp_submit_for_validation', submitSchema.parse({ challenge_id, note: '' })).then(() => true, () => false);

/** Link evidence, or a file upload validated by size, MIME allow-list and magic number before storage. */
export async function addEvidence(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const session = await requireSession();
    const base = {
      challenge_id: fdString(fd, 'challenge_id'), title: fdString(fd, 'title'), description: fdString(fd, 'description'),
      deliverable_id: fdString(fd, 'deliverable_id'), task_id: fdString(fd, 'task_id'), competency_ids: fdAll(fd, 'competency_ids'),
      is_public: fdBool(fd, 'is_public'), previous_id: fdString(fd, 'previous_id'),
    };
    if (fdString(fd, 'source') === 'file') {
      await limitAttempts([{ rule: LIMITS.upload, id: session.userId }]);
      const input = fileEvidenceSchema.parse(base);
      const file = fd.get('file');
      if (!(file instanceof File)) throw new AppError('evidence_source_required', 400, 'file');
      const stored = await storeEvidenceFile(session, input.challenge_id, file);
      try {
        await write('sp_add_evidence', { ...input, ...stored });
      } catch (error) {
        await removeEvidenceFile(session, stored.storage_path);
        throw error;
      }
    } else {
      await write('sp_add_evidence', linkEvidenceSchema.parse({ ...base, kind: fdString(fd, 'kind') || 'link', url: fdString(fd, 'url') }));
    }
    if (fdString(fd, 'then') !== 'submit') return { message: 'added' };
    return { message: (await sendDrafts(base.challenge_id)) ? 'submitted' : 'saved_not_sent' };
  });
}

export async function deleteEvidence(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const session = await requireSession();
    const result = await write<{ storage_path: string | null }>('sp_delete_evidence', { id: fdString(fd, 'id') });
    await removeEvidenceFile(session, result.storage_path);
  });
}

export async function setEvidenceVisibility(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_set_evidence_visibility', { id: fdString(fd, 'id'), is_public: fdBool(fd, 'is_public') }); });
}

export async function saveVath(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    await write('sp_save_vath', vathSchema.parse({
      id: fdString(fd, 'id'), challenge_id: fdString(fd, 'challenge_id'), activity_date: fdString(fd, 'activity_date'), activity: fdString(fd, 'activity'),
      description: fdString(fd, 'description'), hours: fdString(fd, 'hours'), task_id: fdString(fd, 'task_id'), evidence_ids: fdAll(fd, 'evidence_ids'),
    }));
    return { message: 'saved' };
  });
}

/**
 * "Registrar avance": the task, its evidence and the hours, from one form. It goes through the same procedures as the
 * separate forms, so every rule still holds. If one of them refuses, what the previous ones left is taken back: sending
 * the form again does not duplicate anything.
 */
export async function logProgress(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const session = await requireSession();
    const input = progressSchema.parse({
      challenge_id: fdString(fd, 'challenge_id'), task_id: fdString(fd, 'task_id'), new_task: fdString(fd, 'new_task'), description: fdString(fd, 'description'),
      activity_date: fdString(fd, 'activity_date'), hours: fdString(fd, 'hours'), source: fdString(fd, 'source'), deliverable_id: fdString(fd, 'deliverable_id'),
      competency_ids: fdAll(fd, 'competency_ids'), is_public: fdBool(fd, 'is_public'), task_done: fdBool(fd, 'task_done'),
    });
    const { challenge_id, description, deliverable_id, competency_ids, is_public } = input;
    const activity = headline(description);
    const isNew = input.task_id === NEW_TASK;
    if (isNew && input.new_task.length < 2) throw new AppError('field_required', 400, 'new_task');
    const chosen = fdAll(fd, 'evidence_ids');
    if (input.source === 'existing' && chosen.length === 0) throw new AppError('field_required', 400, 'evidence_ids');
    const file = fd.get('file');
    if (input.source === 'file' && !(file instanceof File && file.size > 0)) throw new AppError('evidence_source_required', 400, 'file');
    if (input.source === 'file') await limitAttempts([{ rule: LIMITS.upload, id: session.userId }]);
    const about = { challenge_id, title: activity, description, deliverable_id, competency_ids, is_public, previous_id: '' };
    // The link is checked before anything is saved, like the rest of the form.
    const link = input.source === 'link' ? linkEvidenceSchema.omit({ task_id: true }).parse({ ...about, kind: 'link', url: fdString(fd, 'url') }) : null;

    const undo: (() => Promise<unknown>)[] = [];
    try {
      let task_id = input.task_id;
      if (isNew) {
        const task = await write<{ id: string }>('sp_save_task', taskSchema.parse({
          id: '', challenge_id, title: input.new_task, description: '', status: 'in_progress', assignee_id: session.userId, deliverable_id: deliverable_id ?? '', due_date: '',
        }));
        task_id = task.id;
        undo.push(() => write('sp_delete_task', { task_id }));
      }
      const evidence_ids = [...chosen];
      if (link) {
        evidence_ids.push((await write<{ id: string }>('sp_add_evidence', { ...link, task_id })).id);
      } else if (file instanceof File && input.source === 'file') {
        const stored = await storeEvidenceFile(session, challenge_id, file);
        undo.push(() => removeEvidenceFile(session, stored.storage_path));
        evidence_ids.push((await write<{ id: string }>('sp_add_evidence', { ...fileEvidenceSchema.parse({ ...about, task_id }), ...stored })).id);
      }
      const added = evidence_ids.slice(chosen.length);
      if (added.length > 0) undo.push(() => write('sp_delete_evidence', { id: added[0] }));
      await write('sp_save_vath', vathSchema.parse({ id: '', challenge_id, activity_date: input.activity_date, activity, description, hours: input.hours, task_id, evidence_ids }));
      if (input.task_done) await write('sp_set_task_status', { task_id, status: 'done' }).catch(() => undefined); // the hours are what matters
    } catch (error) {
      for (const step of undo.reverse()) await step().catch(() => undefined);
      throw error;
    }
    if (fdString(fd, 'then') !== 'submit') return { message: 'saved' };
    return { message: (await sendDrafts(challenge_id)) ? 'submitted' : 'saved_not_sent' };
  });
}

export async function deleteVath(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => { await write('sp_delete_vath', { id: fdString(fd, 'id') }); });
}

export async function submitForValidation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const input = { challenge_id: fdString(fd, 'challenge_id'), note: fdString(fd, 'note') };
  const result = await runAction(async () => {
    const saved = await write<{ request_id: string }>('sp_submit_for_validation', submitSchema.parse(input));
    return { message: 'submitted', id: saved.request_id };
  });
  if (result.ok) redirect(`/workspace/${input.challenge_id}?tab=validation&submitted=1`);
  return result;
}
