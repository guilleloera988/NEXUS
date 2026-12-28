import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE } from '@/lib/action-state';

/*
 * "Registrar avance": one form that creates the task, the evidence and the hours. It is all or nothing: what it saved is
 * taken back when a later part is refused, so nobody finds half an entry or a file nobody asked to keep.
 */
const CHALLENGE = '40000000-0000-4000-8000-000000000001';
const TASK = '50000000-0000-4000-8000-000000000001';
const EVIDENCE = '60000000-0000-4000-8000-000000000001';
const calls: [string, Record<string, unknown>][] = [];
let answers: Record<string, unknown> = {};
const removed: string[] = [];

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/lib/server/email', () => ({ scheduleEmailDispatch: () => undefined }));
vi.mock('@/lib/server/rate-limit', () => ({ LIMITS: { upload: {} }, limitAttempts: async () => undefined }));
vi.mock('@/lib/server/backend', () => ({
  requireSession: async () => ({ userId: 'a0000000-0000-4000-8000-000000000001' }),
  write: async (name: string, input: Record<string, unknown>) => {
    calls.push([name, input]);
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    return answer ?? {};
  },
}));
vi.mock('@/lib/server/storage', () => ({
  storeEvidenceFile: async () => ({ storage_path: 'ruta/archivo.pdf', file_name: 'archivo.pdf', mime_type: 'application/pdf', size_bytes: 3, kind: 'pdf' }),
  removeEvidenceFile: async (_session: unknown, path: string) => { removed.push(path); },
}));

const { logProgress } = await import('@/actions/workspace');
const { AppError } = await import('@/lib/server/errors');

function entry(change: Record<string, string | File | null> = {}) {
  const fd = new FormData();
  const base: Record<string, string | File | null> = {
    challenge_id: CHALLENGE, task_id: 'new', new_task: 'Entrevistas', description: 'Entrevisté a tres vendedores. Anoté sus quejas.', activity_date: '2026-12-20', hours: '4',
    source: 'link', url: 'https://example.com/notas', deliverable_id: '', ...change,
  };
  for (const [key, value] of Object.entries(base)) if (value !== null) fd.append(key, value);
  return fd;
}
const names = () => calls.map(([name]) => name);

beforeEach(() => {
  calls.length = 0;
  removed.length = 0;
  answers = { sp_save_task: { id: TASK }, sp_add_evidence: { id: EVIDENCE }, sp_save_vath: { id: 'x' } };
});

describe('logging progress in one form', () => {
  it('creates the task, the evidence and the hours, tied to each other', async () => {
    expect(await logProgress(IDLE, entry())).toMatchObject({ ok: true, message: 'saved' });
    expect(names()).toEqual(['sp_save_task', 'sp_add_evidence', 'sp_save_vath']);
    expect(calls[1][1]).toMatchObject({ task_id: TASK, kind: 'link', url: 'https://example.com/notas', title: 'Entrevisté a tres vendedores' });
    expect(calls[2][1]).toMatchObject({ task_id: TASK, evidence_ids: [EVIDENCE], hours: 4, activity: 'Entrevisté a tres vendedores' });
  });

  it('uses the task and the evidence that already exist', async () => {
    expect(await logProgress(IDLE, entry({ task_id: TASK, new_task: '', source: 'existing', url: '', evidence_ids: EVIDENCE, task_done: 'on' }))).toMatchObject({ ok: true });
    expect(names()).toEqual(['sp_save_vath', 'sp_set_task_status']);
    expect(calls[0][1]).toMatchObject({ task_id: TASK, evidence_ids: [EVIDENCE] });
  });

  it('checks the whole form before saving anything', async () => {
    expect(await logProgress(IDLE, entry({ url: 'ftp://nope' }))).toMatchObject({ ok: false, field: 'url' });
    expect(await logProgress(IDLE, entry({ new_task: '' }))).toMatchObject({ ok: false, field: 'new_task' });
    expect(await logProgress(IDLE, entry({ source: 'existing', url: '' }))).toMatchObject({ ok: false, field: 'evidence_ids' });
    expect(await logProgress(IDLE, entry({ source: 'file', url: '' }))).toMatchObject({ ok: false, field: 'file' });
    expect(await logProgress(IDLE, entry({ hours: '0' }))).toMatchObject({ ok: false, field: 'hours' });
    expect(names()).toEqual([]);
  });

  it('takes back everything it saved when the hours are refused', async () => {
    answers.sp_save_vath = new AppError('future_date', 400, 'activity_date');
    const file = new File(['%PDF'], 'archivo.pdf', { type: 'application/pdf' });
    expect(await logProgress(IDLE, entry({ source: 'file', url: '', file }))).toMatchObject({ ok: false, field: 'activity_date' });
    expect(names()).toEqual(['sp_save_task', 'sp_add_evidence', 'sp_save_vath', 'sp_delete_evidence', 'sp_delete_task']);
    expect(calls[3][1]).toEqual({ id: EVIDENCE });
    expect(calls[4][1]).toEqual({ task_id: TASK });
    expect(removed).toEqual(['ruta/archivo.pdf']);
  });

  it('never deletes a task or an evidence it did not create', async () => {
    answers.sp_save_vath = new AppError('future_date', 400, 'activity_date');
    await logProgress(IDLE, entry({ task_id: TASK, new_task: '', source: 'existing', url: '', evidence_ids: EVIDENCE }));
    expect(names()).toEqual(['sp_save_vath']);
  });

  it('can send it to the supervisor at once, and says so when it could only be saved', async () => {
    expect(await logProgress(IDLE, entry({ then: 'submit' }))).toMatchObject({ ok: true, message: 'submitted' });
    expect(calls.at(-1)).toEqual(['sp_submit_for_validation', { challenge_id: CHALLENGE, note: '' }]);
    answers.sp_submit_for_validation = new AppError('request_pending', 409);
    expect(await logProgress(IDLE, entry({ then: 'submit' }))).toMatchObject({ ok: true, message: 'saved_not_sent' });
    expect(names()).not.toContain('sp_delete_task');
  });
});
