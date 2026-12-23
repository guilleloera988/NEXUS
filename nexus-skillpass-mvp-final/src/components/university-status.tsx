import Link from 'next/link';
import { Alert } from '@/components/ui/primitives';
import { fmt, type Messages } from '@/lib/i18n';
import type { MyUniversity } from '@/lib/types';

/**
 * Where a student's request to a university stands. Whoever signed up from a university's link leaves the request when
 * finishing the profile, so without this nothing told them that it was still waiting, or that it was refused.
 */
export function UniversityRequestStatus({ membership, t, className = '' }: { membership: MyUniversity | null; t: Messages; className?: string }) {
  const request = membership?.university ? null : membership?.request;
  if (!request) return null;
  const pending = request.status === 'pending';
  return (
    <Alert tone={pending ? 'info' : 'warning'} className={className}>
      {fmt(t.onboarding.student.membership[request.status], { university: request.name })}
      {!pending && <> <Link href="/profile?edit=1" className="font-semibold underline underline-offset-2">{t.profile.edit}</Link></>}
    </Alert>
  );
}
