'use client';

import { useState, type ReactNode } from 'react';
import type { ActionState } from '@/lib/action-state';
import { useI18n } from '@/lib/i18n/client';
import { ActionForm, SubmitButton, errorText, useFormAction } from './form';
import { Dialog } from './interactive';

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
type Values = Record<string, string>;

const Hidden = ({ values }: { values: Values }) => Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);

/**
 * A button that acts at once, with its hidden values (and a list at most), for the server-rendered pages. How it went,
 * refusals and lost connections included, is said above the page: there is no room beside the button, and the row it
 * belongs to often leaves with the answer.
 */
export function QuickForm({ action, values, notice, className, children }: {
  action: Action; values: Values; notice?: string; className?: string; children: ReactNode;
}) {
  const { t } = useI18n();
  const [, form] = useFormAction(action, notice, (state) => errorText(t, state));
  return <form {...form} className={className}><Hidden values={values} />{children}</form>;
}

/** For what cannot be undone, or not easily: the button asks first, and the form is sent from the question. */
export function ConfirmForm({ action, values, notice, trigger, triggerLabel, triggerClassName = 'btn-ghost btn-sm text-danger-700', title, text, confirm, danger = true }: {
  action: Action; values: Values; notice?: string; trigger: ReactNode; triggerLabel?: string; triggerClassName?: string; title: string; text: string; confirm: string; danger?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} title={title} trigger={trigger} triggerLabel={triggerLabel} triggerClassName={triggerClassName}>
      <ActionForm action={action} notice={notice} onSuccess={() => setOpen(false)} className="space-y-4">
        <Hidden values={values} />
        <p className="text-sm text-ink-700">{text}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-outline" onClick={() => setOpen(false)}>{t.common.cancel}</button>
          <SubmitButton className={danger ? 'btn-danger' : 'btn-primary'} pendingLabel={t.common.saving}>{confirm}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
