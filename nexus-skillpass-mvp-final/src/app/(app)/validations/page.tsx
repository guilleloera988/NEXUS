import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, ClipboardCheck } from 'lucide-react';
import { Avatar, Badge, Card, EmptyState, PageHeader, StatusBadge } from '@/components/ui/primitives';
import { formatHours, formatRelative } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { Outcome } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.validations.title };
}

interface Queue {
  pending: { id: string; created_at: string; student_note: string; challenge_id: string; challenge_title: string; student: { id: string; full_name: string; career: string; university: string | null }; vath_count: number; evidence_count: number; hours: number }[];
  completed: { id: string; completed_at: string; outcome: Outcome; challenge_title: string; student_name: string; completed_by_name: string | null; credential_code: string | null }[];
}

export default async function ValidationsPage() {
  await requireMe();
  const { t, locale } = await getMessages();
  const V = t.validations;
  const queue = await read<Queue>('sp_validation_queue');
  return (
    <>
      <PageHeader title={V.title} subtitle={V.subtitle} />
      {queue.pending.length === 0 ? <EmptyState icon={<ClipboardCheck className="size-6" />} title={V.empty} text={V.emptyText} /> : (
        <ul className="card divide-y divide-ink-200">
          {queue.pending.map((r) => (
            <li key={r.id} className="group relative flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 transition hover:bg-gold-50 sm:px-6">
              <Avatar name={r.student.full_name} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold leading-snug">{r.student.full_name}</p>
                <p className="text-[15px] text-ink-700">{r.challenge_title}</p>
                <p className="mt-0.5 text-sm text-ink-600">{fmt(V.sent, { hours: plural(t.counts.hours, formatHours(locale, r.hours)), evidence: plural(t.counts.evidence, r.evidence_count), when: formatRelative(locale, r.created_at) })}</p>
              </div>
              <Link href={`/validations/${r.id}`} transitionTypes={['navegar']} aria-label={`${V.review}: ${r.student.full_name}`} className="btn-primary after:absolute after:inset-0 max-sm:w-full">{V.review}</Link>
            </li>
          ))}
        </ul>
      )}
      {queue.completed.length > 0 && (
        <Card title={V.completed} className="mt-8" bodyClassName="">
          <ul className="divide-y divide-ink-200">
            {queue.completed.map((r) => (
              <li key={r.id}>
                <Link href={`/validations/${r.id}`} transitionTypes={['navegar']} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3 transition hover:bg-gold-50 sm:px-6">
                  <span className="min-w-0 flex-1"><span className="font-semibold">{r.student_name}</span> <span className="text-ink-600">· {r.challenge_title}</span></span>
                  {r.credential_code && <Badge tone="dark"><Award className="size-3.5" aria-hidden /> {V.withCredential}</Badge>}
                  <StatusBadge status={r.outcome} label={t.status.outcome[r.outcome]} />
                  <span className="text-sm text-ink-500">{formatRelative(locale, r.completed_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
