import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

/** A sentence whose {email} becomes a link to the support mailbox (improvement B7). Works in server and client components. */
export function SupportLine({ template, subject }: { template: string; subject: string }) {
  const [before, after = ''] = template.split('{email}');
  return (
    <>
      {before}
      <a href={supportMailto(subject)} className="break-all font-semibold text-ink-700 underline underline-offset-4 hover:text-ink-950">{SUPPORT_EMAIL}</a>
      {after}
    </>
  );
}
