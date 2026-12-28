import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, Download, Flag, Users } from 'lucide-react';
import { setUniversityHoursGoal } from '@/actions/profile';
import { ColumnChart, HBarChart } from '@/components/charts';
import { ActionForm, Field, SubmitButton } from '@/components/ui/form';
import { Badge, Card, EmptyState, PageHeader, ProgressBar, ScrollArea } from '@/components/ui/primitives';
import { RemoveStudentButton } from '@/components/university-membership';
import { DOT, formatHours, formatNumber } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { publicDemoUrl } from '@/lib/server/env';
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
  if (data.pending || !data.funnel) {
    return (
      <>
        <PageHeader title={P.title} subtitle={P.subtitle} />
        <EmptyState icon={<Users className="size-6" />} title={P.pendingTitle} text={P.pendingText}
          action={me.mode !== 'demo' && publicDemoUrl() ? <a href="/demo" target="_blank" rel="noopener" className="btn-outline">{t.dashboard.university.preview.demo}</a> : undefined} />
      </>
    );
  }
  const org = data.organization;
  const f = data.funnel;
  const students = data.students ?? [];
  const pct = (n: number) => (f.linked > 0 ? Math.round((n * 100) / f.linked) : 0);
  const funnel = (['linked', 'onboarded', 'applied', 'participating', 'hours_verified', 'credentialed', 'certified'] as const)
    .map((k) => ({ label: P.funnel[k], value: f[k], display: k === 'linked' ? formatNumber(locale, f[k]) : `${formatNumber(locale, f[k])}\u00a0· ${pct(f[k])}%` }));
  const weekLabel = (w: string) => { const [, m, d] = w.split('-'); return `${Number(d)}/${Number(m)}`; };
  const weekly = data.weekly ?? [];
  const certificateHref = (code: string) => `/verify/${code}${me.mode === 'demo' && me.demoId ? `?demo=${me.demoId}` : ''}`;
  const state = (x: (typeof students)[number]) => (
    <>
      <Badge tone={STATUS_TONE[x.status]}>{P.status[x.status]}</Badge>
      {x.stalled && <span className="mt-1 flex items-center gap-1 text-[13px] text-warning-700"><AlertTriangle className="size-3.5 shrink-0" aria-hidden />{P.stalledFlag}</span>}
    </>
  );
  const certificate = (x: (typeof students)[number]) => x.certificate && (
    <>
      <Link href={certificateHref(x.certificate.code)} className="inline-flex items-center gap-1 font-mono text-[13px] underline decoration-ink-300 underline-offset-4 hover:decoration-gold-500">{x.certificate.code}</Link>
      {x.certificate.current === false && <span className="mt-1 flex items-center gap-1 text-[13px] text-warning-700"><AlertTriangle className="size-3.5 shrink-0" aria-hidden />{P.certificateOutdated}</span>}
    </>
  );

  return (
    <>
      <PageHeader title={P.title} subtitle={P.subtitle}
        actions={<a href="/api/university/pilot.csv" className="btn-outline"><Download className="size-4" aria-hidden /> {P.exportCsv}</a>} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={P.funnelTitle}>
          <HBarChart data={funnel} tableSummary={t.dashboard.university.viewTable} columns={[P.stage, P.students]} />
        </Card>
        <Card title={P.weeklyHours}>
          <ColumnChart tickEvery={2} height={190} tableSummary={t.dashboard.university.viewTable} columns={[P.week, P.weeklyHours]}
            data={weekly.map((w) => ({ label: weekLabel(w.week), value: Number(w.verified_hours), display: formatHours(locale, w.verified_hours) }))} />
        </Card>
      </div>

      <section className="card mt-6 flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10" aria-labelledby="meta">
        <div className="min-w-0">
          <h2 id="meta" className="text-lg font-bold">{P.goalTitle}</h2>
          {data.goal ? (
            <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
              {([['reached', P.goalReached], ['in_progress', P.goalInProgress], ['not_started', P.goalNotStarted]] as const).map(([k, label]) => (
                <div key={k} className="flex items-baseline gap-2"><dd className="figure text-2xl">{formatNumber(locale, data.goal![k])}</dd><dt className="order-2 text-[15px] text-ink-600">{label}</dt></div>
              ))}
            </dl>
          ) : <p className="mt-1 max-w-2xl text-[15px] text-ink-600">{P.goalNone}</p>}
        </div>
        {org.can_manage ? (
          <ActionForm action={setUniversityHoursGoal} success={P.goalSaved} className="shrink-0">
            <input type="hidden" name="organization_id" value={org.id} />
            <div className="flex items-end gap-2">
              <Field label={P.goalLabel} name="hours_goal" type="number" min={1} max={2000} inputMode="numeric" defaultValue={org.hours_goal ?? ''} className="min-w-0 flex-1 sm:w-44" />
              <SubmitButton className="btn-dark">{t.common.save}</SubmitButton>
            </div>
          </ActionForm>
        ) : data.goal && <p className="text-sm text-ink-600">{fmt(P.goalSetBy, { hours: formatHours(locale, data.goal.hours) })}</p>}
      </section>

      <Card id="estudiantes" title={`${P.studentsTitle} (${students.length})`} className="mt-6 scroll-mt-20" bodyClassName="">
        {students.length === 0 ? (
          <div className="px-5 pb-6 sm:px-6"><EmptyState icon={<Users className="size-6" />} title={P.noStudents} action={<Link href="/organization#join-link" className="btn-primary">{t.dashboard.university.next.invite.action}</Link>} /></div>
        ) : (
          <>
            {/* Phones: one block per student. The table is for wider screens. */}
            <ul className="divide-y divide-ink-200 border-t border-ink-200 md:hidden">
              {students.map((x) => (
                <li key={x.id} className="space-y-2 px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-bold leading-snug">{x.full_name}</p><p className="text-sm text-ink-500">{[x.career, x.semester ? fmt(t.certificate.semester, { n: x.semester }) : null].filter(Boolean).join(DOT) || '—'}</p></div>
                    <p className="figure shrink-0 text-xl leading-tight">{formatHours(locale, x.verified_hours)} h</p>
                  </div>
                  <div className="flex items-center justify-between gap-3"><div>{state(x)}</div><RemoveStudentButton organizationId={org.id} studentId={x.id} name={x.full_name} /></div>
                  {x.certificate && <div>{certificate(x)}</div>}
                </li>
              ))}
            </ul>
            <ScrollArea label={P.studentsTitle} className="hidden border-t border-ink-200 md:block">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col" className="pl-6">{P.colStudent}</th><th scope="col">{P.colStatus}</th><th scope="col" className="text-right">{P.colHours}</th>
                    {data.goal && <th scope="col">{P.colGoal}</th>}<th scope="col" className="text-right">{P.colCredentials}</th><th scope="col">{P.colCertificate}</th>
                    <th scope="col" className="pr-6"><span className="sr-only">{t.common.actions}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((x) => (
                    <tr key={x.id}>
                      <td className="pl-6"><p className="font-semibold text-ink-950">{x.full_name}</p><p className="text-[13px] text-ink-500">{[x.career, x.semester ? fmt(t.certificate.semester, { n: x.semester }) : null].filter(Boolean).join(DOT) || '—'}</p></td>
                      <td>{state(x)}</td>
                      <td className="figure text-right text-base">{formatHours(locale, x.verified_hours)}</td>
                      {data.goal && <td><div className="flex items-center gap-2.5"><div className="w-24"><ProgressBar value={x.progress ?? 0} label={`${P.colGoal}: ${x.full_name}`} /></div><span className="text-[13px] tabular-nums text-ink-600">{x.progress ?? 0}%</span></div></td>}
                      <td className="text-right tabular-nums">{x.credentials}</td>
                      <td>{certificate(x) || <span className="text-ink-400">—</span>}</td>
                      <td className="pr-6 text-right"><RemoveStudentButton organizationId={org.id} studentId={x.id} name={x.full_name} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          </>
        )}
      </Card>
    </>
  );
}
