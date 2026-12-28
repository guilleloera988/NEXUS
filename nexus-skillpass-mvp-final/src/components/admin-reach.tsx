import Link from 'next/link';
import { BellRing } from 'lucide-react';
import { competencyName, DOT, formatRelative } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { AdminReach as Data } from '@/lib/types';
import { Alert, Badge, EmptyState, Figures } from './ui/primitives';

/** How many students each call reached and what came of it (sp_admin_reach; null where the database has none). */
export function AdminReach({ data, t, locale }: { data: Data | null; t: Messages; locale: Locale }) {
  const A = t.match.admin;
  const icon = <BellRing className="size-6" />;
  if (!data) return <EmptyState icon={icon} title={A.unavailable} />;
  const s = data.summary;
  if (s.calls === 0) return <EmptyState icon={icon} title={A.empty} text={A.emptyText} />;
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  return (
    <>
      {s.nobody > 0 && <Alert tone="gold" className="mb-6">{plural(A.open, s.nobody)}</Alert>}
      <Figures items={[{ label: A.calls, value: s.calls }, { label: A.told, value: s.told },
        { label: A.applied, value: s.applied, accent: true, hint: s.told > 0 ? fmt(A.share, { n: Math.round((100 * s.applied) / s.told) }) : undefined }, { label: A.accepted, value: s.accepted }]} />
      <ul className="card mt-6 divide-y divide-ink-200">
        {data.items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <Link href={`/challenges/${c.id}`} transitionTypes={['navegar']} className="font-bold leading-snug hover:underline">{c.title}</Link>
              <p className="text-[15px] text-ink-600">{[c.organization, t.status.challenge[c.status], formatRelative(locale, c.matched_at)].join(DOT)}</p>
              {c.asks && <p className="mt-1 text-[15px] text-ink-800">{fmt(A.asks, { competencies: list.format(c.asks.map((x) => competencyName(locale, x))) })}</p>}
            </div>
            {c.told === 0 ? <Badge tone={c.asks ? 'gold' : 'neutral'}>{A.nobody}</Badge>
              : <p className="text-[15px] text-ink-700">{[plural(A.reached, c.told), plural(A.applications, c.applied), c.accepted > 0 && plural(A.acceptances, c.accepted)].filter(Boolean).join(DOT)}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
