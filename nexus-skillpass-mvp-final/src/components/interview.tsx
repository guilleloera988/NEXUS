'use client';

import { useState } from 'react';
import { ArrowRight, MessagesSquare } from 'lucide-react';
import { switchPersona } from '@/actions/demo';
import { decideInterview, requestInterview, saveInterviewResult } from '@/actions/interviews';
import { firstName } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { InterviewKind, InterviewTarget } from '@/lib/types';
import { ActionForm, Choice, Field, SubmitButton } from './ui/form';
import { Dialog } from './ui/interactive';
import { Alert } from './ui/primitives';

/** What a company says to ask for an interview, from the page of a credential (`code`) or from a profile (`studentId`). */
export function InterviewForm({ name, organization, code, studentId, onDone }: {
  name: string; organization: NonNullable<InterviewTarget['organization']>; code?: string; studentId?: string; onDone?: () => void;
}) {
  const { t } = useI18n();
  const F = t.interview.form;
  const [kind, setKind] = useState<InterviewKind | null>(null);
  const who = { name: firstName(name), organization: organization.name };
  return (
    <ActionForm action={requestInterview} notice={(s) => fmt(s.message === 'waiting' ? F.saved : F.sent, who)} onSuccess={onDone} className="space-y-5">
      {code ? <input type="hidden" name="code" value={code} /> : <input type="hidden" name="student_id" value={studentId} />}
      <Choice name="kind" legend={F.kind} value={kind} onChange={setKind} options={(['job', 'internship', 'project'] as const).map((value) => ({ value, label: t.interview.kinds[value] }))} />
      <Field label={F.position} name="position" required minLength={2} maxLength={120} placeholder={F.positionPlaceholder} />
      <Field as="textarea" label={F.message} name="message" maxLength={600} rows={3} placeholder={F.messagePlaceholder} />
      {organization.status === 'pending' && <Alert tone="gold">{fmt(F.pending, who)}</Alert>}
      <SubmitButton className="btn-primary w-full">{F.send}</SubmitButton>
      <p className="text-sm text-ink-600">{fmt(F.who, who)}</p>
    </ActionForm>
  );
}

export function InterviewDialog({ className, ...form }: { name: string; organization: NonNullable<InterviewTarget['organization']>; studentId: string; className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const name = firstName(form.name);
  return (
    <Dialog open={open} onOpenChange={setOpen} title={fmt(t.interview.page.title, { name })} triggerClassName={className} trigger={<><MessagesSquare className="size-4" aria-hidden /> {fmt(t.interview.ask, { name })}</>}>
      <InterviewForm {...form} onDone={() => setOpen(false)} />
    </Dialog>
  );
}

/** The student's answer. A «yes» says before pressing it what it shares. */
export function InterviewAnswer({ id, organization }: { id: string; organization: string }) {
  const { t } = useI18n();
  const S = t.interview.list.student;
  return (
    <ActionForm action={decideInterview} notice={(s) => (s.message === 'accept' ? S.acceptedNotice : S.declinedNotice)} className="space-y-4">
      <input type="hidden" name="interview_id" value={id} />
      <Field as="textarea" label={S.note} name="note" maxLength={400} rows={2} placeholder={S.notePlaceholder} />
      <p className="text-sm text-ink-600">{fmt(S.acceptText, { organization })}</p>
      <div className="flex flex-wrap gap-2.5 max-sm:[&>*]:w-full">
        <SubmitButton name="decision" value="accept" className="btn-primary">{S.accept}</SubmitButton>
        <SubmitButton name="decision" value="decline" className="btn-outline">{S.decline}</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** One tap, from either side, once the interview happened. */
export function InterviewOutcome({ id, yes, no }: { id: string; yes: string; no: string }) {
  const { t } = useI18n();
  const L = t.interview.list;
  return (
    <ActionForm action={saveInterviewResult} notice={L.resultSaved} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-ink-200 pt-4">
      <input type="hidden" name="interview_id" value={id} />
      <p className="font-semibold">{L.result}</p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="result" value="hired" className="btn-dark btn-sm">{yes}</SubmitButton>
        <SubmitButton name="result" value="not_hired" className="btn-outline btn-sm">{no}</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** In the demo there is no company to register: whoever looks at the button enters as the one that already exists. */
export function TryAsCompany({ next }: { next: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={switchPersona}>
      <input type="hidden" name="persona" value="company" />
      <input type="hidden" name="next" value={next} />
      <SubmitButton className="btn-primary btn-lg max-sm:w-full">{t.interview.page.demoAction} <ArrowRight className="size-5" aria-hidden /></SubmitButton>
    </ActionForm>
  );
}
