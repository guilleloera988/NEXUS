import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, Award, Download, ExternalLink, Flag, Target } from 'lucide-react';
import { setUniversityHoursGoal } from '@/actions/profile';
import { ColumnChart, HBarChart } from '@/components/charts';
import { ActionForm, Field, SubmitButton } from '@/components/ui/form';
import { Alert, Badge, Card, EmptyState, PageHeader } from '@/components/ui/primitives';
import { formatHours, formatNumber } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { UniversityPilot } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.pilot.title };
}

const STATUS_TONE = { not_started: 'neutral', applied: 'info', active: 'gold', completed: 'success' } as const;

export default async function PilotPage() {
  const me = await requireMe();
  if (me.profile.role !== 'university') redirect('/dashboard');
  const { t, locale } = await getMessages();
  const P = t.pilot;
  // Databases without migration 20261205000001 have no pilot board.
  const data = await read<UniversityPilot>('sp_university_pilot').catch(() => null);
  if (!data?.organization) return <><PageHeader title={P.title} /><EmptyState icon={<Flag className="size-6" />} title={data ? t.dashboard.university.noOrg : P.unavailable} /></>;
  if (data.pending || !data.funnel || !data.attention) {
    return <><PageHeader kicker={t.roles.university} title={P.title} /><Alert tone="warning">{t.dashboard.university.pending}</Alert></>;
  }
  const org = data.organization;
  const f = data.funnel;
  const a = data.attention;
  const students = data.students ?? [];
  const pct = (n: number) => (f.linked > 0 ? Math.round((n * 100) / f.linked) : 0);
  const funnel = (['linked', 'onboarded', 'applied', 'participating', 'hours_verified', 'credentialed', 'certified'] as const)
    .map((k) => ({ label: P.funnel[k], value: f[k], display: k === 'linked' ? formatNumber(locale, f[k]) : `${formatNumber(locale, f[k])} · ${pct(f[k])}%` }));
  const weekLabel = (w: string) => { const [, m, d] = w.split('-'); return `${Number(d)}/${Number(m)}`; };
  const weekly = data.weekly ?? [];
  const attention = [
    { key: 'pending_requests', n: a.pending_requests, text: plural(P.attention.pendingRequests, a.pending_requests), href: '/dashboard' },
    { key: 'validations_waiting', n: a.validations_waiting, text: a.oldest_validation_days
      ? plural(P.attention.validationsWaitingOld, a.validations_waiting, { days: plural(t.counts.days, a.oldest_validation_days) })
      : plural(P.attention.validationsWaiting, a.validations_waiting) },
    { key: 'hours_waiting', n: a.hours_waiting, text: plural(P.attention.hoursWaiting, a.hours_waiting) },
    { key: 'not_applied', n: a.not_applied, text: plural(P.attention.notApplied, a.not_applied) },
    { key: 'stalled', n: a.stalled, text: plural(P.attention.stalled, a.stalled) },
  ];

  return (
    <>
      <PageHeader kicker={org.name} title={P.title} subtitle={P.subtitle}
        actions={<>
          <Link href="/dashboard" className="btn-outline">{t.nav.analytics}</Link>
          <a href="/api/university/pilot.csv" className="btn-outline"><Download className="size-4" aria-hidden /> {P.exportCsv}</a>
        </>} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={P.funnelTitle}>
          <p className="mb-4 text-sm text-ink-600">{P.funnelText}</p>
          <HBarChart data={funnel} tableSummary={t.dashboard.university.viewTable} columns={[P.stage, P.students]} />
        </Card>

        <Card title={P.attentionTitle}>
          <ul className="space-y-3">
            {attention.map((x) => (
              <li key={x.key} className="flex items-start gap-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold ${x.n > 0 ? 'bg-warning-50 text-warning-700' : 'bg-ink-50 text-ink-500'}`}>{x.n}</span>
                <p className="pt-1 text-sm text-ink-700">{x.text}{x.href && x.n > 0 && <> <Link href={x.href} className="link">{P.attention.review}</Link></>}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card title={P.goalTitle}>
          {data.goal ? (
            <dl className="grid grid-cols-3 gap-3">
              {([['reached', P.goalReached, Award], ['in_progress', P.goalInProgress, Target], ['not_started', P.goalNotStarted, Flag]] as const).map(([k, label, Icon]) => (
                <div key={k} className={`rounded-xl border border-ink-100 p-3 ${k === 'reached' ? 'bg-gold-50/60' : ''}`}>
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-600"><Icon className="size-3.5 shrink-0 text-gold-600" aria-hidden />{label}</dt>
                  <dd className="mt-1 text-2xl font-extrabold tabular-nums text-ink-950">{formatNumber(locale, data.goal![k])}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-sm text-ink-600">{P.goalNone}</p>}
          {org.can_manage ? (
            <ActionForm action={setUniversityHoursGoal} success={P.goalSaved} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="organization_id" value={org.id} />
              <Field label={P.goalLabel} name="hours_goal" type="number" min={1} max={2000} inputMode="numeric" defaultValue={org.hours_goal ?? ''} help={P.goalHelp} className="sm:w-64" />
              <SubmitButton className="btn-dark sm:mb-6">{t.common.save}</SubmitButton>
            </ActionForm>
          ) : data.goal && <p className="mt-3 text-xs text-ink-500">{fmt(P.goalSetBy, { hours: formatHours(locale, data.goal.hours) })}</p>}
        </Card>

        <Card title={P.weeklyTitle}>
          <p className="mb-3 text-xs font-semibold text-ink-600">{P.weeklyHours}</p>
          <ColumnChart tickEvery={2} tableSummary={t.dashboard.university.viewTable} columns={[P.week, P.weeklyHours]}
            data={weekly.map((w) => ({ label: weekLabel(w.week), value: Number(w.verified_hours), display: formatHours(locale, w.verified_hours) }))} />
          <p className="mb-3 mt-6 text-xs font-semibold text-ink-600">{P.weeklyApplications}</p>
          <ColumnChart tickEvery={2} tableSummary={t.dashboard.university.viewTable} columns={[P.week, P.weeklyApplications]}
            data={weekly.map((w) => ({ label: weekLabel(w.week), value: w.applications, display: formatNumber(locale, w.applications) }))} />
        </Card>

        <Card title={`${P.studentsTitle} (${students.length})`} className="lg:col-span-2" scrollLabel={students.length > 0 ? P.studentsTitle : undefined}>
          {students.length === 0 ? <p className="text-sm text-ink-500">{P.noStudents}</p> : (
            <table className="table min-w-[760px]">
              <thead>
                <tr>
                  <th scope="col">{P.colStudent}</th><th scope="col">{P.colStatus}</th><th scope="col" className="text-right">{P.colHours}</th>
                  {data.goal && <th scope="col">{P.colGoal}</th>}<th scope="col" className="text-right">{P.colCredentials}</th><th scope="col">{P.colCertificate}</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td><p className="font-semibold">{s.full_name}{s.is_demo && <Badge tone="gold" className="ml-2">DEMO</Badge>}</p><p className="text-xs text-ink-500">{[s.career, s.semester ? fmt(t.certificate.semester, { n: s.semester }) : null].filter(Boolean).join(' · ') || '—'}</p></td>
                    <td>
                      <Badge tone={STATUS_TONE[s.status]}>{P.status[s.status]}</Badge>
                      {s.stalled && <p className="mt-1 inline-flex items-center gap-1 text-xs text-warning-700"><AlertTriangle className="size-3.5" aria-hidden />{P.stalledFlag}</p>}
                    </td>
                    <td className="text-right font-semibold">{formatHours(locale, s.verified_hours)}</td>
                    {data.goal && (
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 rounded-full bg-ink-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.progress ?? 0} aria-label={`${P.colGoal}: ${s.full_name}`}>
                            <div className="h-2 rounded-full bg-gold-500" style={{ width: `${s.progress ?? 0}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-ink-600">{s.progress ?? 0}%</span>
                        </div>
                      </td>
                    )}
                    <td className="text-right">{s.credentials}</td>
                    <td>{s.certificate ? <>
                      <Link href={`/verify/${s.certificate.code}${me.mode === 'demo' && me.demoId ? `?demo=${me.demoId}` : ''}`} className="inline-flex items-center gap-1 font-mono text-xs hover:underline">
                        <ExternalLink className="size-3.5" aria-hidden />{s.certificate.code}</Link>
                      {s.certificate.current === false && <p className="mt-1 inline-flex items-center gap-1 text-xs text-warning-700"><AlertTriangle className="size-3.5" aria-hidden />{P.certificateOutdated}</p>}
                    </> : <span className="text-xs text-ink-500">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
