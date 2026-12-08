import { Mail, ShieldAlert, TriangleAlert } from 'lucide-react';
import { CopyButton } from '@/components/ui/interactive';
import type { Messages } from '@/lib/i18n';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

/** How to reach support (help center, improvement B7): the mailbox, what to include, what never to send. */
export function SupportCard({ t }: { t: Messages }) {
  const C = t.help.contact;
  const [before, after = ''] = C.text.split('{email}');
  const mailto = supportMailto(C.mailSubject);
  return (
    <div className="card overflow-hidden">
      <div className="grid gap-6 p-6 md:grid-cols-[1fr_17rem]">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold">{C.title}</h2>
          <p className="mt-2 text-ink-700">{before}<a href={mailto} className="break-all font-semibold text-ink-950 underline underline-offset-4">{SUPPORT_EMAIL}</a>{after}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={mailto} className="btn-primary"><Mail className="size-4" aria-hidden /> {C.write}</a>
            <CopyButton value={SUPPORT_EMAIL} label={C.copy} className="btn-outline" />
          </div>
          <h3 className="mt-6 text-sm font-bold">{C.includeTitle}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">
            {C.include.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="mt-4 flex gap-2 rounded-xl bg-warning-50 p-3 text-sm text-warning-700"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{C.never}</p>
        </div>
        <aside className="rounded-2xl bg-ink-50 p-5">
          <h3 className="flex items-start gap-2 text-sm font-bold"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-700" aria-hidden />{C.incidentsTitle}</h3>
          <p className="mt-2 text-sm text-ink-700">{C.incidentsText}</p>
        </aside>
      </div>
    </div>
  );
}
