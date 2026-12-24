'use client';

import Link from 'next/link';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import { joinUniversity, setJoinLink } from '@/actions/university';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { ActionForm, Checkbox, Field, FormFeedback, SubmitButton, useFormAction } from './ui/form';
import { ConfirmForm } from './ui/quick-form';

/** Managers create the link, change its settings, replace it or turn it off (migration 20261203000001). */
export function JoinLinkSettings({ organizationId, link }: {
  organizationId: string; link: { auto_approve: boolean } | null;
}) {
  const { t } = useI18n();
  const J = t.joinLink;
  if (!link) {
    return (
      <ActionForm action={setJoinLink} notice={J.saved}>
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="action" value="save" />
        <SubmitButton className="btn-primary" pendingLabel={t.common.saving}>{J.create}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <details className="group mt-4 border-t border-ink-200 pt-1">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">{J.settings} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
      <ActionForm action={setJoinLink} success={J.saved} className="space-y-3 pt-1">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="action" value="save" />
        <Checkbox name="auto_approve" label={J.autoApprove} help={J.autoApproveHelp} defaultChecked={link.auto_approve} />
        <Field as="select" name="days" label={J.duration} defaultValue="30" className="max-w-xs"
          options={[7, 30, 90].map((n) => ({ value: String(n), label: fmt(J.days, { n }) }))} />
        <div className="flex flex-wrap items-center gap-2"><SubmitButton className="btn-dark" pendingLabel={t.common.saving}>{J.save}</SubmitButton></div>
      </ActionForm>
      <div className="mt-4 flex flex-wrap gap-2">
        <ConfirmAction organizationId={organizationId} action="rotate" label={J.rotate} text={J.rotateConfirm} done={J.rotated} />
        <ConfirmAction organizationId={organizationId} action="disable" label={J.disable} text={J.disableConfirm} done={J.disabled} danger />
      </div>
    </details>
  );
}

function ConfirmAction({ organizationId, action, label, text, done, danger = false }: {
  organizationId: string; action: 'rotate' | 'disable'; label: string; text: string; done: string; danger?: boolean;
}) {
  return (
    <ConfirmForm action={setJoinLink} values={{ organization_id: organizationId, action }} notice={done} trigger={label} triggerClassName={danger ? 'btn-danger btn-sm' : 'btn-outline btn-sm'}
      title={label} text={text} confirm={label} danger={danger} />
  );
}

/** The signed-in student confirms joining the university of the link; then goes on. */
export function JoinUniversityForm({ token, university, continueHref }: { token: string; university: string; continueHref: string }) {
  const { t } = useI18n();
  const J = t.joinLink;
  const [state, form] = useFormAction(joinUniversity);
  const status = state.ok ? String(state.message ?? '') : '';
  if (status === 'linked' || status === 'pending' || status === 'refused' || status === 'already') {
    const name = String(state.data?.university ?? university);
    return (
      <div className="space-y-4" role="status" aria-live="polite">
        <p className={`flex items-start gap-2 rounded-[4px] px-4 py-3 font-semibold ${status === 'refused' ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700'}`}>
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> {fmt(J[status], { university: name })}
        </p>
        <Link href={continueHref} className="btn-primary">{J.continue}</Link>
      </div>
    );
  }
  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <SubmitButton className="btn-primary" pendingLabel={J.joining}>{fmt(J.joinButton, { university })}</SubmitButton>
      <FormFeedback state={state} t={t} />
    </form>
  );
}
