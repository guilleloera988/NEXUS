'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { joinUniversity, setJoinLink } from '@/actions/university';
import { IDLE } from '@/lib/action-state';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { ActionForm, Checkbox, Field, FormFeedback, SubmitButton } from './ui/form';
import { Dialog } from './ui/interactive';

/** Managers create the link, change its settings, replace it or turn it off (migration 20261203000001). */
export function JoinLinkSettings({ organizationId, link }: {
  organizationId: string; link: { auto_approve: boolean } | null;
}) {
  const { t } = useI18n();
  const J = t.joinLink;
  if (!link) {
    return (
      <ActionForm action={setJoinLink} success={J.saved}>
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="action" value="save" />
        <SubmitButton className="btn-primary" pendingLabel={t.common.saving}>{J.create}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <div className="space-y-4">
      <ActionForm action={setJoinLink} success={J.saved} className="space-y-3">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="action" value="save" />
        <Checkbox name="auto_approve" label={J.autoApprove} help={J.autoApproveHelp} defaultChecked={link.auto_approve} />
        <Field as="select" name="days" label={J.duration} defaultValue="30" className="max-w-xs"
          options={[7, 30, 90].map((n) => ({ value: String(n), label: fmt(J.days, { n }) }))} />
        <SubmitButton className="btn-outline btn-sm" pendingLabel={t.common.saving}>{J.save}</SubmitButton>
      </ActionForm>
      <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-3">
        <ConfirmAction organizationId={organizationId} action="rotate" label={J.rotate} text={J.rotateConfirm} done={J.rotated} />
        <ConfirmAction organizationId={organizationId} action="disable" label={J.disable} text={J.disableConfirm} done={J.disabled} danger />
      </div>
    </div>
  );
}

function ConfirmAction({ organizationId, action, label, text, done, danger = false }: {
  organizationId: string; action: 'rotate' | 'disable'; label: string; text: string; done: string; danger?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} title={label} triggerClassName={`btn-ghost btn-sm ${danger ? 'text-danger-700' : ''}`} trigger={label}>
      <ActionForm action={setJoinLink} success={done} onSuccess={() => setOpen(false)} className="space-y-4">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="action" value={action} />
        <p className="text-sm text-ink-700">{text}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-outline" onClick={() => setOpen(false)}>{t.common.cancel}</button>
          <SubmitButton className={danger ? 'btn-danger' : 'btn-primary'} pendingLabel={t.common.saving}>{label}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

/** The signed-in student confirms joining the university of the link; then goes on. */
export function JoinUniversityForm({ token, university, continueHref }: { token: string; university: string; continueHref: string }) {
  const { t } = useI18n();
  const J = t.joinLink;
  const [state, action] = useActionState(joinUniversity, IDLE);
  const status = state.ok ? String(state.message ?? '') : '';
  if (status === 'linked' || status === 'pending' || status === 'refused' || status === 'already') {
    const name = String(state.data?.university ?? university);
    return (
      <div className="space-y-4" role="status" aria-live="polite">
        <p className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium ${status === 'refused' ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700'}`}>
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> {fmt(J[status], { university: name })}
        </p>
        <Link href={continueHref} className="btn-primary">{J.continue}</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <SubmitButton className="btn-primary" pendingLabel={J.joining}>{fmt(J.joinButton, { university })}</SubmitButton>
      <FormFeedback state={state} t={t} />
    </form>
  );
}
