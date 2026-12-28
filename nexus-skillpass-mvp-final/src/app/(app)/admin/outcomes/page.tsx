import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MessageSquareQuote } from 'lucide-react';
import { AdminInterviews } from '@/components/admin-interviews';
import { AdminReach } from '@/components/admin-reach';
import { CopyButton } from '@/components/ui/interactive';
import { Badge, Card, EmptyState, Figures, LinkTabs, PageHeader } from '@/components/ui/primitives';
import { DOT, formatHours, formatRelative } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { AdminInterviews as Interviews, AdminOutcomes, AdminReach as Reach } from '@/lib/types';

const PAGE_SIZE = 20;
const TONES = { yes: 'success', partly: 'gold', maybe: 'gold', no: 'neutral' } as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.outcome.admin.title };
}

/** What companies say when a challenge finishes: each answer is a case, ready to copy when the company allows it. */
export default async function AdminOutcomesPage({ searchParams }: PageProps<'/admin/outcomes'>) {
  const me = await requireMe();
  if (me.profile.role !== 'admin') redirect('/dashboard');
  const { t, locale } = await getMessages();
  const O = t.outcome.admin;
  const { page: raw, tab } = await searchParams;
  const tabs = <LinkTabs label={O.title} active={tab === 'interviews' || tab === 'calls' ? tab : 'challenges'} tabs={[{ key: 'challenges', label: t.interview.admin.challengesTab, href: '/admin/outcomes' },
    { key: 'calls', label: t.match.admin.tab, href: '/admin/outcomes?tab=calls' }, { key: 'interviews', label: t.interview.admin.tab, href: '/admin/outcomes?tab=interviews' }]} />;
  if (tab === 'calls') {
    return <><PageHeader title={O.title} subtitle={t.match.admin.subtitle} />{tabs}<AdminReach data={await read<Reach>('sp_admin_reach').catch(() => null)} t={t} locale={locale} /></>;
  }
  if (tab === 'interviews') {
    return <><PageHeader title={O.title} subtitle={t.interview.admin.subtitle} />{tabs}<AdminInterviews data={await read<Interviews>('sp_admin_interviews').catch(() => null)} t={t} locale={locale} /></>;
  }
  const page = Math.max(1, Math.min(1000, Number.parseInt(typeof raw === 'string' ? raw : '1', 10) || 1));
  // Databases without migration 20261225000002 keep no outcomes.
  const data = await read<AdminOutcomes>('sp_admin_outcomes', { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }).catch(() => null);
  if (!data) return <><PageHeader title={O.title} subtitle={O.subtitle} />{tabs}<EmptyState icon={<MessageSquareQuote className="size-6" />} title={O.unavailable} /></>;
  const { summary: s, items, waiting } = data;
  const pages = Math.max(1, Math.ceil(s.answered / PAGE_SIZE));
  const maybe = (n: number) => (n > 0 ? fmt(O.maybe, { n }) : undefined);
  return (
    <>
      <PageHeader title={O.title} subtitle={O.subtitle} />
      {tabs}
      {s.finished === 0 ? <EmptyState icon={<MessageSquareQuote className="size-6" />} title={O.empty} text={O.emptyText} /> : (
        <>
          <Figures items={[
            { label: O.answered, value: fmt(O.answeredOf, { n: s.answered, total: s.finished }) },
            { label: O.useful, value: s.useful, hint: s.partly > 0 ? fmt(O.partly, { n: s.partly }) : undefined, accent: true },
            { label: O.hire, value: s.hire, hint: maybe(s.hire_maybe) },
            { label: O.repeat, value: s.repeat, hint: maybe(s.repeat_maybe) },
          ]} />
          <div className={`mt-6 grid items-start gap-6 ${waiting.length > 0 ? 'lg:grid-cols-[minmax(0,1fr)_22rem]' : ''}`}>
            <div className="space-y-5">
              {items.length === 0 ? <EmptyState icon={<MessageSquareQuote className="size-6" />} title={O.empty} text={O.emptyText} /> : items.map((x) => {
                const people = plural(O.people, x.team);
                const hours = plural(t.counts.hours, formatHours(locale, x.verified_hours));
                return (
                  <article key={x.challenge_id} className="card p-5 sm:p-6">
                    <p className="font-bold">{x.organization}</p>
                    <Link href={`/challenges/${x.challenge_id}`} className="text-ink-600 hover:underline">{x.title}</Link>
                    {x.change_note
                      ? <blockquote className="mt-4 font-display text-xl font-bold leading-snug sm:text-2xl">«{x.change_note}»</blockquote>
                      : <p className="mt-4 text-ink-500">{O.noNote}</p>}
                    <ul className="mt-4 flex flex-wrap gap-2">
                      <li><Badge tone={TONES[x.useful]}>{O.said.useful[x.useful]}</Badge></li>
                      {x.would_hire && <li><Badge tone={TONES[x.would_hire]}>{O.said.hire[x.would_hire]}</Badge></li>}
                      {x.would_repeat && <li><Badge tone={TONES[x.would_repeat]}>{O.said.repeat[x.would_repeat]}</Badge></li>}
                    </ul>
                    <p className="mt-4 text-sm text-ink-500">{[[x.answered_by, x.answered_by_role].filter(Boolean).join(', '), people, plural(t.counts.hoursVerified, formatHours(locale, x.verified_hours)), formatRelative(locale, x.corrected_at)].filter(Boolean).join(DOT)}</p>
                    {x.change_note && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink-200 pt-4">
                        {x.quotable ? (
                          <>
                            <CopyButton label={O.copy} className="btn-primary btn-sm"
                              value={fmt(O.copyText, { note: x.change_note, name: x.answered_by ?? '', organization: x.organization, challenge: x.title, team: people, hours })} />
                            <span className="text-sm text-ink-600">{O.mayQuote}</span>
                          </>
                        ) : <span className="text-sm text-ink-600">{O.mayNotQuote}</span>}
                      </div>
                    )}
                  </article>
                );
              })}
              {pages > 1 && (
                <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t.common.page}>
                  {page > 1 ? <Link href={`/admin/outcomes?page=${page - 1}`} className="btn-outline btn-sm">{t.common.previous}</Link> : <span />}
                  <span className="text-ink-600">{fmt(t.dashboard.admin.pageInfo, { page, pages })}</span>
                  {page < pages ? <Link href={`/admin/outcomes?page=${page + 1}`} className="btn-outline btn-sm">{t.common.next}</Link> : <span />}
                </nav>
              )}
            </div>
            {waiting.length > 0 && (
              <Card title={O.waiting}>
                <p className="text-[15px] text-ink-600">{O.waitingText}</p>
                <ul className="mt-4 divide-y divide-ink-200">
                  {waiting.map((x) => (
                    <li key={x.challenge_id} className="py-3 first:pt-0 last:pb-0">
                      <p className="font-semibold">{x.organization}</p>
                      <Link href={`/challenges/${x.challenge_id}`} className="text-sm text-ink-600 hover:underline">{x.title}</Link>
                      <p className="text-[13px] text-ink-500">{fmt(O.closed, { when: formatRelative(locale, x.closed_at) })}</p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}
    </>
  );
}
