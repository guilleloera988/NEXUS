'use client';

import { Download, Trash2 } from 'lucide-react';
import { deleteMyAccount } from '@/actions/auth';
import { ActionForm, Checkbox, Field, SubmitButton } from '@/components/ui/form';
import { Dialog } from '@/components/ui/interactive';
import { Alert } from '@/components/ui/primitives';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { DeletionPreview } from '@/lib/types';

/** Right of access (download) and of cancellation (delete the account), on the profile page. */
export function AccountDataCard({ preview, needsPassword }: { preview: DeletionPreview; needsPassword: boolean }) {
  const { t } = useI18n();
  const A = t.account;
  const errors = t.errors as Record<string, string>;
  const consequences = [
    A.consequences.signIn,
    preview.active_credentials > 0 && fmt(A.consequences.credentials, { count: preview.active_credentials }),
    preview.active_participations > 0 && fmt(A.consequences.participations, { count: preview.active_participations }),
    preview.open_applications > 0 && fmt(A.consequences.applications, { count: preview.open_applications }),
    preview.organizations.length > 0 && fmt(A.consequences.organizations, { organizations: preview.organizations.join(', ') }),
    A.consequences.kept,
    preview.kept_files > 0 && fmt(A.consequences.files, { count: preview.kept_files }),
  ].filter((c): c is string => Boolean(c));
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-ink-600">{A.downloadHelp}</p>
        <a href="/api/me/export" download className="btn-outline mt-3"><Download className="size-4" aria-hidden /> {A.download}</a>
      </div>
      <div className="border-t border-ink-100 pt-4">
        <p className="text-sm text-ink-600">{A.deleteHelp}</p>
        <Dialog trigger={<><Trash2 className="size-4" aria-hidden /> {A.delete}</>} title={A.deleteTitle} triggerClassName="btn-danger mt-3">
          <div className="space-y-4 p-5">
            <p className="text-sm font-semibold text-ink-900">{A.deleteIntro}</p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-700">{consequences.map((c) => <li key={c}>{c}</li>)}</ul>
            {preview.blockers.length > 0 ? (
              <Alert tone="warning" title={A.blocked}>
                <ul className="list-disc space-y-1 pl-5">{preview.blockers.map((b) => <li key={b}>{errors[b] ?? errors.generic}</li>)}</ul>
              </Alert>
            ) : (
              <ActionForm action={deleteMyAccount} className="space-y-4">
                {needsPassword && <Field label={A.password} name="password" type="password" autoComplete="current-password" required />}
                <Checkbox name="confirm" label={A.confirm} required />
                <SubmitButton className="btn-danger w-full" pendingLabel={A.deleting}>{A.submit}</SubmitButton>
              </ActionForm>
            )}
          </div>
        </Dialog>
      </div>
    </div>
  );
}
