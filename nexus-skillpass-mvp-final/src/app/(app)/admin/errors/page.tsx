import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Activity, CheckCircle2, RotateCcw } from 'lucide-react';
import { resolveAppError } from '@/actions/admin';
import { ColumnChart } from '@/components/charts';
import { SubmitButton } from '@/components/ui/form';
import { Alert, Badge, EmptyState, Figures, PageHeader } from '@/components/ui/primitives';
import { QuickForm } from '@/components/ui/quick-form';
import { DOT, formatDateTime, formatNumber, formatRelative } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { AppErrorGroup, AppErrorLog } from '@/lib/types';

const STATUSES = ['open', 'resolved', 'all'] as const;
type Status = (typeof STATUSES)[number];

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.adminErrors.title };
}

const SOURCE_TONE: Record<AppErrorGroup['source'], 'danger' | 'warning' | 'info' | 'neutral'> = {
  render: 'danger', route: 'danger', action: 'danger', proxy: 'danger', rpc: 'warning', client: 'info',
};

export default async function AdminErrorsPage({ searchParams }: PageProps<'/admin/errors'>) {
  const me = await requireMe();
  if (me.profile.role !== 'admin') redirect('/dashboard');
  const { t, locale } = await getMessages();
  const E = t.adminErrors;
  const sp = await searchParams;
  const status: Status = (STATUSES as readonly string[]).includes(String(sp.status)) ? (sp.status as Status) : 'open';
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 100) : '';
  // Databases without migration 20261205000002 have no error log.
  const data = await read<AppErrorLog>('sp_admin_app_errors', { status, q }).catch(() => null);
  const href = (next: { status?: Status; q?: string }) => {
    const u = new URLSearchParams();
    const s = next.status ?? status;
    const nq = next.q ?? q;
    if (s !== 'open') u.set('status', s);
    if (nq) u.set('q', nq);
    const query = u.toString();
    return `/admin/errors${query ? `?${query}` : ''}`;
  };
  if (!data) {
    return (
      <>
        <PageHeader title={E.title} subtitle={E.subtitle} />
        <EmptyState icon={<Activity className="size-6" />} title={E.unavailable} />
      </>
    );
  }
  const s = data.summary;
  const hourLabel = (iso: string) => `${new Intl.DateTimeFormat('en-US', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Mexico_City' }).format(new Date(iso))}:00`;

  return (
    <>
      <PageHeader title={E.title} subtitle={E.subtitle}
        actions={status === 'open' && data.errors.length > 0 && !q ? (
          <QuickForm action={resolveAppError} values={{ id: 'all' }} notice={t.common.saved}>
            <SubmitButton className="btn-outline"><CheckCircle2 className="size-4" aria-hidden /> {E.resolveAll}</SubmitButton>
          </QuickForm>
        ) : undefined} />

      <Figures items={[
        { label: E.statOpen, value: formatNumber(locale, s.open), accent: s.open > 0 },
        { label: E.statOccurrences, value: formatNumber(locale, s.occurrences_24h) },
        { label: E.statNew, value: formatNumber(locale, s.new_7d) },
        { label: E.statLast, value: <span className="text-xl">{s.last_seen_at ? formatRelative(locale, s.last_seen_at) : E.never}</span> },
      ]} />

      <section className="card card-pad mt-6" aria-labelledby="errors-chart">
        <h2 id="errors-chart" className="mb-3 text-lg font-bold">{E.chartTitle}</h2>
        <ColumnChart tableSummary={E.viewTable} columns={[E.hourCol, E.hitsCol]} height={110} tickEvery={4}
          data={data.hourly.map((h) => ({ label: hourLabel(h.hour), value: h.hits, display: formatNumber(locale, h.hits) }))} />
      </section>

      <div className="mb-4 mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <form method="get" role="search" className="flex w-full max-w-md gap-2">
          {status !== 'open' && <input type="hidden" name="status" value={status} />}
          <label htmlFor="errors-q" className="sr-only">{t.common.search}</label>
          <input id="errors-q" name="q" type="search" defaultValue={q} placeholder={E.searchPlaceholder} className="input" />
          <button type="submit" className="btn-dark">{t.common.search}</button>
        </form>
        <div className="flex flex-wrap gap-1.5" aria-label={t.common.filter}>
          {STATUSES.map((value) => (
            <Link key={value} href={href({ status: value })} className={`chip ${status === value ? 'chip-active' : ''}`} aria-current={status === value ? 'true' : undefined}>
              {E.statuses[value]}{value === 'open' ? ` (${s.open})` : value === 'resolved' ? ` (${s.resolved})` : ''}
            </Link>
          ))}
        </div>
      </div>
      <p className="mb-4 text-sm text-ink-600">{E.refHint}</p>

      {data.errors.length === 0 ? (
        <EmptyState icon={<CheckCircle2 className="size-6" />}
          title={q ? fmt(E.emptySearch, { q }) : status === 'resolved' ? E.emptyResolved : E.emptyOpen}
          text={q || status === 'resolved' ? undefined : E.emptyOpenText} />
      ) : (
        <ul className="space-y-3">
          {data.errors.map((e) => (
            <li key={e.id} className="card p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge tone={SOURCE_TONE[e.source]}>{E.sources[e.source]}</Badge>
                    {e.reopened_at && !e.resolved_at && <Badge tone="warning">{E.back}</Badge>}
                    <span className="font-bold text-ink-900">{e.name || 'Error'}</span>
                    {e.route && <code className="break-all font-mono text-[13px] text-ink-600">{e.route}</code>}
                  </p>
                  <p className="mt-1.5 break-words text-ink-800">{e.message || '—'}</p>
                  <p className="mt-1.5 text-sm text-ink-600">
                    {[e.occurrences === 1 ? E.timesOne : fmt(E.times, { n: formatNumber(locale, e.occurrences) }), fmt(E.last24h, { n: formatNumber(locale, e.hits_24h) }),
                      fmt(E.firstSeen, { when: formatRelative(locale, e.first_seen_at) }), fmt(E.lastSeen, { when: formatRelative(locale, e.last_seen_at) })].join(DOT)}
                  </p>
                  {e.resolved_at && (
                    <p className="mt-1 text-sm text-success-700">
                      {e.resolved_by ? fmt(E.resolvedBy, { when: formatRelative(locale, e.resolved_at), name: e.resolved_by }) : fmt(E.resolvedNoName, { when: formatRelative(locale, e.resolved_at) })}
                    </p>
                  )}
                </div>
                <QuickForm action={resolveAppError} values={{ id: e.id, resolved: e.resolved_at ? 'false' : 'true' }} notice={t.common.saved} className="shrink-0">
                  <SubmitButton className={e.resolved_at ? 'btn-outline btn-sm' : 'btn-primary btn-sm'}>
                    {e.resolved_at ? <><RotateCcw className="size-4" aria-hidden /> {E.reopen}</> : <><CheckCircle2 className="size-4" aria-hidden /> {E.resolve}</>}
                  </SubmitButton>
                </QuickForm>
              </div>
              <details className="mt-3 border-t border-ink-200 pt-2">
                <summary className="cursor-pointer py-1 text-sm font-semibold text-ink-700">{E.details}</summary>
                <dl className="mt-2 grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[9rem_1fr]">
                  {([[E.ref, e.digest], [E.path, e.path], [E.release, e.release], [E.browser, e.browser], [E.firstSeenAt, formatDateTime(locale, e.first_seen_at)],
                    [E.lastSeenAt, formatDateTime(locale, e.last_seen_at)]] as const).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="contents"><dt className="font-semibold text-ink-600">{k}</dt><dd className="break-all font-mono text-ink-800">{v}</dd></div>
                  ))}
                </dl>
                {e.stack && <pre className="mt-2 max-h-64 overflow-auto rounded-[4px] bg-ink-950 p-3 text-xs leading-relaxed text-ink-100"><code>{e.stack}</code></pre>}
              </details>
            </li>
          ))}
        </ul>
      )}
      <Alert tone="info" className="mt-6">{E.uptimeNote}</Alert>
    </>
  );
}
