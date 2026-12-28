'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FileStack, Link2, Plus, Send, Upload } from 'lucide-react';
import { addEvidence, logProgress, saveTask, saveVath, submitForValidation } from '@/actions/workspace';
import { LINK_KINDS } from '@/lib/constants';
import { competencyName, formatBytes, formatHours, localToday } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { shrinkPhoto } from '@/lib/shrink-photo';
import type { Competency, Deliverable, Evidence, Task, VathEntry } from '@/lib/types';
import { NEW_TASK } from '@/lib/progress';
import { ActionForm, Checkbox, ChipGroup, Field, FieldBox, SubmitButton } from '../ui/form';
import { Dialog, Segmented } from '../ui/interactive';
import { Alert, HexIcon } from '../ui/primitives';

export function TaskDialog({ challengeId, team, deliverables, task }: {
  challengeId: string; team: { student_id: string; full_name: string }[]; deliverables: Deliverable[]; task?: Task;
}) {
  const { t } = useI18n();
  const T = t.workspace.tasks;
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} title={task ? t.common.edit : T.add} trigger={task ? t.common.edit : <><Plus className="size-4" aria-hidden /> {T.add}</>}
      triggerClassName={task ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'}>
      <ActionForm action={saveTask} className="space-y-4" notice={T.saved} onSuccess={() => setOpen(false)}>
        <input type="hidden" name="challenge_id" value={challengeId} />
        {task && <input type="hidden" name="id" value={task.id} />}
        {task && <input type="hidden" name="status" value={task.status} />}
        <Field label={T.fields.title} name="title" required minLength={2} maxLength={160} defaultValue={task?.title} />
        <Field as="textarea" label={T.fields.description} name="description" maxLength={1500} rows={3} defaultValue={task?.description} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field as="select" label={T.fields.assignee} name="assignee_id" placeholder={T.unassigned} defaultValue={task?.assignee_id ?? ''}
            options={team.map((m) => ({ value: m.student_id, label: m.full_name }))} />
          <Field as="select" label={T.fields.deliverable} name="deliverable_id" placeholder={t.common.none} defaultValue={task?.deliverable_id ?? ''}
            options={deliverables.map((d) => ({ value: d.id, label: d.title }))} />
          <Field label={T.fields.dueDate} name="due_date" type="date" defaultValue={task?.due_date ?? ''} />
        </div>
        <div className="flex justify-end"><SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}

/** A `?name=1` that opened a dialog: once closed, a reload must not open it again. */
function forgetParam(name: string) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(name)) return;
  url.searchParams.delete(name);
  window.history.replaceState(null, '', url);
}

/** New evidence or, with `previous`, its next version: what the supervisor asked for is in sight and it can be sent at once. */
export function EvidenceDialog({ challengeId, deliverables, tasks, competencies, publicationAllowed, maxMb, supervisor, previous, startOpen = false, trigger, className }: {
  challengeId: string; deliverables: Deliverable[]; tasks: Task[]; competencies: Competency[]; publicationAllowed: boolean; maxMb: number; supervisor: string; previous?: Evidence;
  startOpen?: boolean; trigger?: string; className?: string;
}) {
  const { t, locale } = useI18n();
  const E = t.workspace.evidence;
  const P = t.workspace.progressForm;
  const [open, setOpen] = useState(startOpen);
  const show = (value: boolean) => { setOpen(value); if (!value) forgetParam('fix'); };
  const [source, setSource] = useState<'file' | 'link'>(previous?.has_file ? 'file' : previous ? 'link' : 'file');
  return (
    <Dialog open={open} onOpenChange={show} wide title={previous ? E.newVersion : E.add}
      trigger={trigger ?? (previous ? E.newVersion : <><Plus className="size-4" aria-hidden /> {E.add}</>)} triggerClassName={className ?? (previous ? 'btn-ghost btn-sm' : 'btn-outline btn-sm')}>
      {tasks.length === 0 ? (
        <Alert tone="warning">
          {E.taskFirst}{' '}
          <Link href={`/workspace/${challengeId}?tab=tasks`} className="font-semibold underline" onClick={() => show(false)}>{E.goToTasks}</Link>
        </Alert>
      ) : (
        <ActionForm action={addEvidence} className="space-y-4" onSuccess={() => show(false)}
          notice={(state) => (state.message === 'submitted' ? fmt(P.sent, { supervisor }) : state.message === 'saved_not_sent' ? P.savedNotSent : E.added)}>
          {previous?.review_comment && <p className="border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700"><span className="font-semibold">{E.reviewComment}:</span> {previous.review_comment}</p>}
          <input type="hidden" name="challenge_id" value={challengeId} />
          <input type="hidden" name="source" value={source} />
          {previous && <input type="hidden" name="previous_id" value={previous.id} />}
          <Segmented legend={E.source} value={source} onChange={setSource} options={[{ value: 'file', label: E.uploadFile, icon: Upload }, { value: 'link', label: E.addLink, icon: Link2 }]} />
          <Field label={t.common.title} name="title" required minLength={2} maxLength={160} defaultValue={previous?.title} />
          <Field as="textarea" label={t.common.description} name="description" maxLength={2000} rows={3} defaultValue={previous?.description} />
          {source === 'file' ? (
            <FileField maxMb={maxMb} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <Field label={E.url} name="url" type="url" required placeholder="https://" help={E.urlHelp} maxLength={2048} defaultValue={previous?.url ?? ''} />
              <Field as="select" label={E.kind} name="kind" defaultValue={previous?.kind && (LINK_KINDS as readonly string[]).includes(previous.kind) ? previous.kind : 'link'}
                options={LINK_KINDS.map((k) => ({ value: k, label: t.enums.evidenceKind[k] }))} />
            </div>
          )}
          <EvidenceLinks tasks={tasks} deliverables={deliverables} previous={previous} />
          <ChipGroup name="competency_ids" legend={E.competencies} defaultValues={previous?.competency_ids}
            options={competencies.map((c) => ({ value: c.id, label: competencyName(locale, c) }))} />
          {publicationAllowed ? <Checkbox name="is_public" label={E.makePublic} /> : <p className="text-xs text-ink-500">{E.publicNotAllowed}</p>}
          {previous ? (
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <SubmitButton className="btn-outline" pendingLabel={t.common.saving} name="then" value="save">{P.save}</SubmitButton>
              <SubmitButton pendingLabel={t.common.saving} name="then" value="submit"><Send className="size-4" aria-hidden /> {P.saveAndSend}</SubmitButton>
            </div>
          ) : <div className="flex justify-end"><SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton></div>}
        </ActionForm>
      )}
    </Dialog>
  );
}

/**
 * The evidence file. The limit is checked here, before sending it: Vercel answers requests over 4.5 MB itself (413), so
 * the server action never gets to explain it. Phone photos often weigh more than that: they are replaced by a lighter copy.
 */
function FileField({ maxMb }: { maxMb: number }) {
  const { t } = useI18n();
  const E = t.workspace.evidence;
  const id = useId();
  const [note, setNote] = useState<{ tone: 'busy' | 'done' | 'problem'; text: string } | null>(null);
  const [name, setName] = useState('');
  const check = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    setName(file?.name ?? '');
    const max = maxMb * 1024 * 1024;
    // While there is something to say about it, the browser does not let the form go either.
    const say = (tone: 'busy' | 'done' | 'problem', text: string) => { input.setCustomValidity(tone === 'done' ? '' : text); setNote({ tone, text }); };
    if (!file || file.size <= max) { input.setCustomValidity(''); setNote(null); return; }
    say('busy', E.shrinking);
    const copy = await shrinkPhoto(file, max);
    if (input.files?.[0] !== file) return; // another file was chosen in the meantime
    try {
      if (!copy) throw new Error('no copy');
      const files = new DataTransfer();
      files.items.add(copy);
      input.files = files.files;
      say('done', fmt(E.shrunk, { from: formatBytes(file.size), to: formatBytes(copy.size) }));
    } catch {
      say('problem', fmt(E.tooLarge, { size: formatBytes(file.size), mb: maxMb }));
    }
  };
  return (
    <div>
      <div className="relative" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
        e.preventDefault();
        const input = e.currentTarget.querySelector('input');
        if (!input || e.dataTransfer.files.length === 0) return;
        const files = new DataTransfer();
        files.items.add(e.dataTransfer.files[0]);
        input.files = files.files;
        void check(input);
      }}>
        <input id={id} name="file" type="file" required className="peer absolute inset-0 size-full cursor-pointer opacity-0"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.zip,.pptx,.docx,.xlsx,.doc,.ppt,.xls" onChange={(e) => void check(e.currentTarget)}
          aria-invalid={note?.tone === 'problem' ? true : undefined} aria-describedby={`${id}-h`} />
        <label htmlFor={id} className="flex items-center gap-4 rounded-[4px] border border-dashed border-ink-400 bg-ink-50 px-4 py-4 transition peer-hover:border-gold-600 peer-hover:bg-gold-50 peer-focus-visible:border-gold-600 peer-focus-visible:ring-3 peer-focus-visible:ring-gold-200">
          <HexIcon className="h-11"><Upload className="size-5" /></HexIcon>
          <span className="min-w-0">
            <span className="block truncate font-semibold text-ink-950">{name || E.file}</span>
            <span className="block text-[13px] text-ink-500">{name ? E.fileChange : E.fileDrop}</span>
          </span>
        </label>
      </div>
      <div id={`${id}-h`}>
        {note?.tone === 'problem' ? <p role="alert" className="mt-1 text-sm font-medium text-danger-700">{note.text}</p>
          : note ? <p role="status" className={`mt-1 text-sm font-medium ${note.tone === 'done' ? 'text-success-700' : 'text-ink-600'}`}>{note.text}</p>
            : <p className="help">{fmt(E.fileHelp, { mb: maxMb })}</p>}
      </div>
    </div>
  );
}

/**
 * Task and deliverable of a piece of evidence. Both are required (the deliverable only when the challenge
 * has deliverables; sp_add_evidence enforces it); choosing a task fills in the deliverable it belongs to.
 * Mounted with the form, so each opening starts from the previous version's values.
 */
function EvidenceLinks({ tasks, deliverables, previous }: { tasks: Task[]; deliverables: Deliverable[]; previous?: Evidence }) {
  const { t } = useI18n();
  const E = t.workspace.evidence;
  const known = (id: string | null | undefined, ids: string[]) => (id && ids.includes(id) ? id : '');
  const [task, setTask] = useState(known(previous?.task_id, tasks.map((x) => x.id)));
  const [deliverable, setDeliverable] = useState(known(previous?.deliverable_id, deliverables.map((d) => d.id)));
  const chooseTask = (id: string) => {
    setTask(id);
    const owner = tasks.find((x) => x.id === id)?.deliverable_id;
    if (owner && deliverables.some((d) => d.id === owner)) setDeliverable(owner);
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FieldBox label={E.task} required>
        {(control) => (
          <select {...control} name="task_id" className="select" value={task} onChange={(e) => chooseTask(e.target.value)}>
            <option value="">{t.common.select}</option>
            {tasks.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        )}
      </FieldBox>
      {deliverables.length > 0 && (
        <FieldBox label={E.deliverable} required>
          {(control) => (
            <select {...control} name="deliverable_id" className="select" value={deliverable} onChange={(e) => setDeliverable(e.target.value)}>
              <option value="">{t.common.select}</option>
              {deliverables.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          )}
        </FieldBox>
      )}
    </div>
  );
}

/** Changes an hours entry that has not been sent. New ones come from ProgressDialog. */
export function VathDialog({ challengeId, tasks, evidence, entry }: { challengeId: string; tasks: Task[]; evidence: Evidence[]; entry: VathEntry }) {
  const { t } = useI18n();
  const V = t.workspace.vath;
  const [open, setOpen] = useState(false);
  const usable = evidence.filter((e) => e.is_mine && e.status !== 'rejected');
  return (
    <Dialog open={open} onOpenChange={setOpen} wide title={V.edit} trigger={t.common.edit} triggerLabel={`${t.common.edit}: ${entry.activity}`} triggerClassName="btn-ghost btn-sm">
      <ActionForm action={saveVath} className="space-y-4" notice={V.saved} onSuccess={() => setOpen(false)}>
        <input type="hidden" name="challenge_id" value={challengeId} />
        <input type="hidden" name="id" value={entry.id} />
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr_1fr]">
          <Field label={V.fields.date} name="activity_date" type="date" required max={localToday()} defaultValue={entry.activity_date} />
          <Field label={V.fields.activity} name="activity" required minLength={3} maxLength={160} defaultValue={entry.activity} />
          <Field label={V.fields.hours} name="hours" type="number" required min={0.25} max={16} step={0.25} inputMode="decimal" defaultValue={entry.submitted_hours} />
        </div>
        <Field as="textarea" label={V.fields.description} name="description" required minLength={10} maxLength={2000} rows={3} defaultValue={entry.description} />
        <Field as="select" label={V.fields.task} name="task_id" placeholder={t.common.none} defaultValue={entry.task_id ?? ''}
          options={tasks.map((task) => ({ value: task.id, label: task.title }))} />
        <fieldset>
          <legend className="label">{V.fields.evidence}</legend>
          {usable.length === 0 ? <Alert tone="warning">{V.noEvidenceYet}</Alert> : (
            <ul className="max-h-48 space-y-2 overflow-y-auto rounded-[4px] border border-ink-200 p-3">
              {usable.map((e) => (
                <li key={e.id}><Checkbox name="evidence_ids" value={e.id} defaultChecked={entry.evidence_ids.includes(e.id)}
                  label={<>{e.title} <span className="text-xs text-ink-500">· {t.enums.evidenceKind[e.kind]}&nbsp;· {t.status.evidence[e.status]}</span></>} /></li>
              ))}
            </ul>
          )}
          <p className="help">{V.evidenceRequired} {V.rules}</p>
        </fieldset>
        <div className="flex justify-end"><SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}

/** "Registrar avance": the task, what was done, the hours and what backs them, in one form. */
export function ProgressDialog({ challengeId, me, tasks, deliverables, evidence, competencies, publicationAllowed, maxMb, supervisor, from, startOpen = false, className = 'btn-primary' }: {
  challengeId: string; me: string; tasks: Task[]; deliverables: Deliverable[]; evidence: Evidence[]; competencies: Competency[]; publicationAllowed: boolean; maxMb: number; supervisor: string;
  /** The first day whose hours count (see hoursFrom). */
  from?: string; startOpen?: boolean; className?: string;
}) {
  const { t, locale } = useI18n();
  const P = t.workspace.progressForm;
  const E = t.workspace.evidence;
  const usable = evidence.filter((e) => e.is_mine && e.status !== 'rejected');
  // The task under way goes first, then the rest of one's own, then nobody's; finished ones last.
  const rank = (x: Task) => (x.status === 'done' ? 4 : 0) + (x.assignee_id === me ? 0 : x.assignee_id ? 2 : 1) + (x.status === 'in_progress' ? 0 : 0.5);
  const ordered = [...tasks].sort((a, b) => rank(a) - rank(b));
  const owner = (id: string) => tasks.find((x) => x.id === id)?.deliverable_id;
  const pending = deliverables.find((d) => (d.evidence_approved ?? 0) === 0) ?? deliverables[0];
  const deliverableFor = (id: string) => deliverables.find((d) => d.id === owner(id))?.id ?? pending?.id ?? '';
  const first = ordered[0]?.id ?? NEW_TASK;
  const [open, setOpen] = useState(startOpen);
  const [task, setTask] = useState(first);
  const [deliverable, setDeliverable] = useState(deliverableFor(first));
  const [source, setSource] = useState<'file' | 'link' | 'existing'>('file');
  const chooseTask = (id: string) => { setTask(id); setDeliverable(deliverableFor(id)); };
  const show = (value: boolean) => {
    setOpen(value);
    if (!value) forgetParam('new');
  };
  return (
    <Dialog open={open} onOpenChange={show} title={P.title} trigger={<><Plus className="size-4" aria-hidden /> {P.title}</>} triggerClassName={className}>
      <ActionForm action={logProgress} className="space-y-5" onSuccess={() => { show(false); setTask(first); setDeliverable(deliverableFor(first)); setSource('file'); }}
        notice={(state) => fmt(state.message === 'submitted' ? P.sent : state.message === 'saved_not_sent' ? P.savedNotSent : P.saved, { supervisor })}>
        <input type="hidden" name="challenge_id" value={challengeId} />
        <input type="hidden" name="source" value={source} />
        <FieldBox label={P.task} required>
          {(control) => (
            <select {...control} name="task_id" className="select" value={task} onChange={(e) => chooseTask(e.target.value)}>
              {ordered.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              <option value={NEW_TASK}>{P.newTask}</option>
            </select>
          )}
        </FieldBox>
        {task === NEW_TASK && <Field label={P.newTaskName} name="new_task" required minLength={2} maxLength={160} placeholder={P.newTaskPlaceholder} />}
        <Field as="textarea" label={P.what} name="description" required minLength={10} maxLength={2000} rows={3} placeholder={P.whatPlaceholder} />
        <div className="grid grid-cols-2 gap-4">
          <Field label={P.hours} name="hours" type="number" required min={0.25} max={16} step={0.25} inputMode="decimal" />
          <Field label={P.date} name="activity_date" type="date" required min={from} max={localToday()} defaultValue={localToday()} />
        </div>
        <div className="space-y-3">
          <Segmented legend={P.proof} value={source} onChange={setSource} options={[
            { value: 'file', label: P.file, icon: Upload }, { value: 'link', label: P.link, icon: Link2 },
            ...(usable.length > 0 ? [{ value: 'existing' as const, label: P.existing, icon: FileStack }] : []),
          ]} />
          {source === 'file' ? <FileField maxMb={maxMb} />
            : source === 'link' ? <Field label={E.url} name="url" type="url" required placeholder="https://" help={E.urlHelp} maxLength={2048} />
              : (
                <fieldset>
                  <legend className="sr-only">{P.existing}</legend>
                  <ul className="max-h-44 space-y-2.5 overflow-y-auto rounded-[4px] border border-ink-200 p-3">
                    {usable.map((e) => <li key={e.id}><Checkbox name="evidence_ids" value={e.id} label={<>{e.title} <span className="font-normal text-ink-500">· {t.status.evidence[e.status]}</span></>} /></li>)}
                  </ul>
                </fieldset>
              )}
        </div>
        <details className="group border-t border-ink-200 pt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">
            <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /> {P.more}
          </summary>
          <div className="space-y-4 pb-1 pt-2">
            {deliverables.length > 0 && (
              <FieldBox label={E.deliverable}>
                {(control) => (
                  <select {...control} name="deliverable_id" className="select" value={deliverable} onChange={(e) => setDeliverable(e.target.value)}>
                    {deliverables.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                  </select>
                )}
              </FieldBox>
            )}
            {source !== 'existing' && competencies.length > 0 && <ChipGroup name="competency_ids" legend={E.competencies} options={competencies.map((c) => ({ value: c.id, label: competencyName(locale, c) }))} />}
            <Checkbox name="task_done" label={P.taskDone} />
            {source !== 'existing' && publicationAllowed && <Checkbox name="is_public" label={E.makePublic} />}
          </div>
        </details>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <SubmitButton className="btn-outline" pendingLabel={t.common.saving} name="then" value="save">{P.save}</SubmitButton>
          <SubmitButton pendingLabel={t.common.saving} name="then" value="submit"><Send className="size-4" aria-hidden /> {P.saveAndSend}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

/** What is still a draft, and the button that sends it all to the supervisor. */
export function SubmitDialog({ challengeId, draftVath, draftHours, draftEvidence, supervisor, className = 'btn-primary' }: {
  challengeId: string; draftVath: number; draftHours: number; draftEvidence: number; supervisor: string; className?: string;
}) {
  const { t, locale } = useI18n();
  const W = t.workspace.validation;
  return (
    <Dialog title={W.submitTitle} trigger={<><Send className="size-4" aria-hidden /> {W.submit}</>} triggerClassName={className}>
      <ActionForm action={submitForValidation} className="space-y-4">
        <input type="hidden" name="challenge_id" value={challengeId} />
        <p className="text-ink-700">{fmt(W.submitText, { vath: plural(t.counts.vathEntries, draftVath), hours: formatHours(locale, draftHours), evidence: plural(t.counts.evidence, draftEvidence), supervisor })}</p>
        <Field as="textarea" label={W.note} name="note" maxLength={1000} rows={2} />
        <div className="flex justify-end"><SubmitButton pendingLabel={t.common.saving}><Send className="size-4" aria-hidden /> {W.submitNow}</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}
