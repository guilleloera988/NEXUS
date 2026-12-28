import { setOrganizationStatus } from '@/actions/admin';
import { ConfirmForm } from '@/components/ui/quick-form';
import { fmt, type Messages } from '@/lib/i18n';

/**
 * Verify or reject an organization. Both ask first, with its name: verifying opens the talent pool to a company, and in
 * a list the next one moves up under the pointer as soon as the first leaves.
 */
export function OrganizationDecision({ id, name, status, t }: { id: string; name: string; status: 'pending' | 'verified' | 'rejected'; t: Messages }) {
  const A = t.dashboard.admin;
  return (
    <div className="flex gap-2">
      {status !== 'verified' && (
        <ConfirmForm action={setOrganizationStatus} values={{ organization_id: id, status: 'verified' }} notice={A.orgVerified} danger={false} triggerClassName="btn-dark btn-sm" trigger={A.verify} triggerLabel={`${A.verify}: ${name}`}
          title={fmt(A.verifyTitle, { name })} text={A.verifyText} confirm={A.verify} />
      )}
      {status !== 'rejected' && (
        <ConfirmForm action={setOrganizationStatus} values={{ organization_id: id, status: 'rejected' }} notice={A.orgRejected} triggerClassName="btn-ghost btn-sm text-danger-700" trigger={status === 'verified' ? A.unverify : A.reject} triggerLabel={`${status === 'verified' ? A.unverify : A.reject}: ${name}`}
          title={fmt(status === 'verified' ? A.unverifyTitle : A.rejectTitle, { name })} text={status === 'verified' ? A.unverifyText : A.rejectText} confirm={status === 'verified' ? A.unverify : A.reject} />
      )}
    </div>
  );
}
