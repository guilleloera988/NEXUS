import Link from 'next/link';
import { MessagesSquare } from 'lucide-react';
import { DOT, formatRelative } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { AdminInterviews as Data } from '@/lib/types';
import { Alert, Badge, EmptyState, Figures } from './ui/primitives';

/** How many interviews the credentials bring and how many end in a job (sp_admin_interviews; null where the database has none). */
export function AdminInterviews({ data, t, locale }: { data: Data | null; t: Messages; locale: Locale }) {
  const A = t.interview.admin;
  const icon = <MessagesSquare className="size-6" />;
  if (!data) return <EmptyState icon={icon} title={A.unavailable} />;
  const s = data.summary;
  if (s.asked === 0) return <EmptyState icon={icon} title={A.empty} text={A.emptyText} />;
  return (
    <>
      {s.waiting > 0 && <Alert tone="gold" className="mb-6">{plural(A.waiting, s.waiting)}. <Link href="/dashboard" className="font-semibold underline underline-offset-4">{t.dashboard.admin.pendingOrgs}</Link></Alert>}
      <Figures items={[{ label: A.asked, value: s.asked }, { label: A.accepted, value: s.accepted }, { label: A.hired, value: s.hired, accent: true }, { label: A.unanswered, value: s.sent }]} />
      <ul className="card mt-6 divide-y divide-ink-200">
        {data.items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="font-bold leading-snug">{fmt(A.line, { organization: i.organization, student: i.student })}</p>
              <p className="text-[15px] text-ink-600">{fmt(t.interview.list.forWhat, { kind: t.interview.kinds[i.kind], position: i.position })}{DOT}{formatRelative(locale, i.result_at ?? i.decided_at ?? i.sent_at ?? i.created_at)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {i.result_side && <span className="text-sm text-ink-500">{A.saidBy[i.result_side]}</span>}
              <Badge tone={i.result === 'hired' ? 'dark' : i.status === 'accepted' ? 'success' : i.status === 'sent' || i.status === 'waiting' ? 'gold' : 'neutral'}>{i.result ? t.interview.results[i.result] : t.interview.status[i.status]}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
