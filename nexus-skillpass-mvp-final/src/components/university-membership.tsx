'use client';

import { decideUniversityRequest, setUniversityDomains } from '@/actions/university';
import { fmt, plural } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { ActionForm, Field, FormFeedback, SubmitButton, useFormAction } from './ui/form';
import { ConfirmForm } from './ui/quick-form';

/** Approve (and, for pending requests, reject) one student's request (university staff). */
export function UniversityRequestActions({ organizationId, studentId, name, canReject = true }: {
  organizationId: string; studentId: string; name: string; canReject?: boolean;
}) {
  const { t } = useI18n();
  const U = t.dashboard.university;
  return (
    <ActionForm action={decideUniversityRequest} className="flex flex-wrap items-center gap-2" notice={(s) => (s.message === 'reject' ? U.rejected : U.approved)}>
      <input type="hidden" name="organization_id" value={organizationId} />
      <input type="hidden" name="student_id" value={studentId} />
      <SubmitButton name="decision" value="approve" className="btn-primary btn-sm" pendingLabel={t.common.saving}>
        <span aria-hidden>{U.approve}</span><span className="sr-only">{`${U.approve}: ${name}`}</span>
      </SubmitButton>
      {canReject && (
        <SubmitButton name="decision" value="reject" className="btn-outline btn-sm" pendingLabel={t.common.saving}>
          <span aria-hidden>{U.reject}</span><span className="sr-only">{`${U.reject}: ${name}`}</span>
        </SubmitButton>
      )}
    </ActionForm>
  );
}

/** Remove a linked student from the university, after a confirmation. */
export function RemoveStudentButton({ organizationId, studentId, name }: { organizationId: string; studentId: string; name: string }) {
  const { t } = useI18n();
  const U = t.dashboard.university;
  return (
    <ConfirmForm action={decideUniversityRequest} values={{ organization_id: organizationId, student_id: studentId, decision: 'remove' }} notice={U.removed}
      title={fmt(U.removeTitle, { name })} text={fmt(U.removeConfirm, { name })} confirm={U.removeStudent}
      trigger={U.removeStudent} triggerLabel={fmt(U.removeTitle, { name })} />
  );
}

/** The university's student e-mail domains (owners and managers). */
export function UniversityDomainsForm({ organizationId, domains }: { organizationId: string; domains: string[] }) {
  const { t } = useI18n();
  const O = t.organization;
  const [state, form] = useFormAction(setUniversityDomains);
  const linked = Number(state.data?.verified ?? 0);
  return (
    <form {...form} className="space-y-4">
      <input type="hidden" name="organization_id" value={organizationId} />
      <Field as="textarea" label={O.domainsLabel} name="student_email_domains" defaultValue={domains.join('\n')} rows={3}
        help={O.domainsHelp} placeholder={O.domainsPlaceholder} />
      <SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton>
      <FormFeedback state={state} t={t} success={linked > 0 ? plural(O.domainsLinked, linked) : O.domainsSaved} />
    </form>
  );
}
