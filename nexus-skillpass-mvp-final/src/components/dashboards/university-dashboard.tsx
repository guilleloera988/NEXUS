import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Building2, Download, FileSpreadsheet, ShieldCheck, Users } from 'lucide-react';
import { ColumnChart, HBarChart, ParticipationBars } from '@/components/charts';
import { Card, EmptyState, Figures, HexIcon, NextStep, PageHeader } from '@/components/ui/primitives';
import { UniversityRequestActions } from '@/components/university-membership';
import { DOT, formatHours, formatNumber, formatRelative } from '@/lib/format';
import { universityStep, type UniversityStep } from '@/lib/next-step';
import type { UniversityPilot } from '@/lib/types';
import { fmt, intlLocale, plural, type Locale, type Messages } from '@/lib/i18n';

export interface UniversityData {
  organization: { id: string; name: string; campus: string; verification_status: string } | null;
  pending?: boolean;
  stats?: Record<'students' | 'participating' | 'challenges' | 'companies' | 'verified_vath' | 'completed_projects' | 'verified_competencies' | 'applications', number>;
  vath_by_career?: { career: string; hours: number; students: number }[];
  participation_by_career?: { career: string; students: number; participating: number }[];
  competencies_top?: { slug: string; name_es: string; name_en: string; students: number }[];
  trend?: { month: string; vath: number; credentials: number }[];
  companies?: { name: string; is_demo: boolean; challenges: number; students: number; verified_hours: number }[];
  students?: { id: string; full_name: string; career: string; semester: number | null; challenges: number; verified_vath: number; competencies: number; credentials: number; active: boolean; is_demo: boolean }[];
}

export interface UniversityRequests {
  organization: { id: string; name: string; verification_status: string; student_email_domains: string[]; can_manage: boolean } | null;
  verified_students?: number;
  requests: { student_id: string; full_name: string; email: string | null; email_confirmed?: boolean; career: string; semester: number | null; requested_at: string; is_demo: boolean }[];
  /** Rejected or removed students who still choose the university (staff can approve them). */
  refused?: { student_id: string; full_name: string; email: string | null; kind: 'rejected' | 'removed'; decided_at: string }[];
}

/** What waits for somebody, worded with its number; the same list feeds the next step. */
export function attentionItems(a: NonNullable<UniversityPilot['attention']>, t: Messages) {
  const P = t.pilot.attention;
  return [
    { key: 'validations_waiting', n: a.validations_waiting, text: a.oldest_validation_days ? plural(P.validationsWaitingOld, a.validations_waiting, { days: plural(t.counts.days, a.oldest_validation_days) }) : plural(P.validationsWaiting, a.validations_waiting) },
    { key: 'hours_waiting', n: a.hours_waiting, text: plural(P.hoursWaiting, a.hours_waiting) },
    { key: 'stalled', n: a.stalled, text: plural(P.stalled, a.stalled) },
    { key: 'not_applied', n: a.not_applied, text: plural(P.notApplied, a.not_applied) },
  ].filter((x) => x.n > 0);
}

/** What the university gets here, for the days when it has nothing of its own to show yet. */
function WhatComes({ t, demoHref }: { t: Messages; demoHref?: string | null }) {
  const W = t.dashboard.university.preview;
  const icons = [Users, ShieldCheck, FileSpreadsheet];
  return (
    <Card title={W.title} className="mt-6">
      <ul className="grid gap-6 md:grid-cols-3">
        {W.items.map((item, i) => {
          const Icon = icons[i];
          return (
            <li key={item.title} className="flex gap-3.5 md:block">
              <HexIcon tone="neutral" className="h-11"><Icon className="size-5" /></HexIcon>
              <div className="min-w-0 md:mt-3"><p className="font-semibold leading-snug text-ink-950">{item.title}</p><p className="mt-1 text-[15px] text-ink-600">{item.text}</p></div>
            </li>
          );
        })}
      </ul>
      {demoHref && <a href={demoHref} target="_blank" rel="noopener" className="link mt-5 inline-block">{W.demo}</a>}
    </Card>
  );
}

export function UniversityDashboard({ data, pilot, requests, t, locale, guide, demoHref }: {
  data: UniversityData; pilot: UniversityPilot | null; requests: UniversityRequests | null; t: Messages; locale: Locale; guide?: ReactNode;
  /** The public demo, when it lives on another site than this account. */
  demoHref?: string | null;
}) {
  const U = t.dashboard.university;
  if (!data.organization) return <><PageHeader title={t.nav.dashboard} /><EmptyState icon={<Building2 className="size-6" />} title={U.noOrg} /></>;
  if (data.pending || !data.stats) {
    return (
      <>
        <PageHeader title={data.organization.name} />
        <NextStep label={U.next.label} title={U.next.pending.title} text={U.next.pending.text}
          action={<Link href="/organization" transitionTypes={['navegar']} className="btn-primary btn-lg">{U.next.pending.action} <ArrowRight className="size-5" aria-hidden /></Link>} />
        {guide && <div className="mt-6">{guide}</div>}
        <WhatComes t={t} demoHref={demoHref} />
      </>
    );
  }
  const s = data.stats;
  const monthLabel = (m: string) => new Intl.DateTimeFormat(intlLocale(locale), { month: 'short', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
  const attention = pilot?.attention ? attentionItems(pilot.attention, t) : [];
  const waitingFor = (key: string) => attention.find((x) => x.key === key)?.n ?? 0;
  const asking = requests?.requests.length ?? 0;
  const step = universityStep({ students: Number(s.students), requests: asking, stalled: waitingFor('stalled'), waiting: waitingFor('validations_waiting') });
  const next = U.next[step];
  const linked = Number(s.students) > 0;
  const hrefs: Record<UniversityStep, string> = { requests: '#solicitudes', invite: '/organization#join-link', stalled: '/pilot#estudiantes', waiting: '/pilot#estudiantes', quiet: '/organization#join-link' };
  // The next step already says one of them.
  const others = attention.filter((x) => x.key !== { stalled: 'stalled', waiting: 'validations_waiting' }[step as string]);
  const n = { requests: asking, invite: 0, stalled: waitingFor('stalled'), waiting: waitingFor('validations_waiting'), quiet: 0 }[step];
  return (
    <>
      <PageHeader title={data.organization.name} actions={linked ? <a href="/api/university/students.csv" className="btn-outline"><Download className="size-4" aria-hidden /> {U.exportCsv}</a> : undefined} />

      <NextStep label={U.next.label} title={typeof next.title === 'string' ? next.title : plural(next.title, n)} text={next.text}
        action={<Link href={hrefs[step]} transitionTypes={step === 'requests' ? undefined : ['navegar']} className="btn-primary btn-lg">{next.action} <ArrowRight className="size-5" aria-hidden /></Link>} />
      {guide && !linked && <div className="mt-6">{guide}</div>}

      {requests?.organization && (asking > 0 || (requests.refused ?? []).length > 0) && (
        <Card id="solicitudes" title={`${U.requestsTitle} (${asking})`} className="mt-6 scroll-mt-20">
          <p className="max-w-3xl text-[15px] text-ink-600">{U.requestsText}</p>
          <p className="mt-1 text-sm text-ink-500">
            {requests.organization.student_email_domains.length > 0
              ? fmt(U.domainsActive, { domains: requests.organization.student_email_domains.join(', ') })
              : requests.organization.can_manage ? U.domainsHint : null}
          </p>
          {asking > 0 && (
            <ul className="mt-4 divide-y divide-ink-200">
              {requests.requests.map((r) => (
                <li key={r.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink-950">{r.full_name}</p>
                    <p className="break-words text-sm text-ink-600">
                      {[r.email_confirmed === false ? `${r.email} (${U.unconfirmedEmail})` : r.email, r.career, r.semester ? `${U.semesterCol} ${r.semester}` : '', fmt(U.requestedAt, { when: formatRelative(locale, r.requested_at) })]
                        .filter(Boolean).join(DOT)}
                    </p>
                  </div>
                  <UniversityRequestActions organizationId={requests.organization!.id} studentId={r.student_id} name={r.full_name} />
                </li>
              ))}
            </ul>
          )}
          {(requests.refused ?? []).length > 0 && (
            <details className="mt-4 border-t border-ink-200 pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-ink-700">{fmt(U.refusedTitle, { n: (requests.refused ?? []).length })}</summary>
              <p className="mt-2 text-sm text-ink-600">{U.refusedText}</p>
              <ul className="mt-2 divide-y divide-ink-200">
                {(requests.refused ?? []).map((r) => (
                  <li key={r.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-950">{r.full_name}</p>
                      <p className="break-words text-sm text-ink-600">{[r.email, `${U.refusedKinds[r.kind]} ${formatRelative(locale, r.decided_at)}`].filter(Boolean).join(DOT)}</p>
                    </div>
                    <UniversityRequestActions organizationId={requests.organization!.id} studentId={r.student_id} name={r.full_name} canReject={false} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      {linked && <Figures className="mt-6" items={[
        { label: plural(t.nouns.students, s.students), value: formatNumber(locale, s.students), hint: fmt(U.participatingOf, { a: s.participating, b: s.students }), href: '/pilot#estudiantes' },
        { label: U.verifiedVath, value: formatHours(locale, s.verified_vath), accent: true },
        { label: plural(t.nouns.projects, s.completed_projects), value: formatNumber(locale, s.completed_projects) },
        { label: plural(t.nouns.companies, s.companies), value: formatNumber(locale, s.companies) },
      ]} />}

      {others.length > 0 && (
        <Card title={t.pilot.attentionTitle} className="mt-6" action={<Link href="/pilot#estudiantes" transitionTypes={['navegar']} className="trazo">{U.seeStudents}</Link>}>
          <ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">
            {others.map((x) => (
              <li key={x.key} className="flex items-center gap-3.5"><span className="hex figure grid h-11 shrink-0 place-items-center bg-gold-400 text-ink-950">{x.n}</span><span className="text-[15px] leading-snug text-ink-800">{x.text}</span></li>
            ))}
          </ul>
        </Card>
      )}

      {/* Charts without a single project are four empty boxes. */}
      {Number(s.participating) === 0 ? <WhatComes t={t} demoHref={demoHref} /> : <>
      <h2 className="mb-4 mt-12 text-2xl font-extrabold">{U.reports}</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={U.vathByCareer}>
          {(data.vath_by_career ?? []).length === 0 ? <p className="text-sm text-ink-500">{U.noData}</p> : (
            <HBarChart tableSummary={U.viewTable} columns={[U.careerCol, U.vathCol]}
              data={(data.vath_by_career ?? []).map((r) => ({ label: r.career, value: Number(r.hours), display: `${formatHours(locale, r.hours)} h` }))} />
          )}
        </Card>
        <Card title={U.trend}>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-600">{U.trendVath}</p>
              <ColumnChart tableSummary={U.viewTable} columns={[U.month, U.trendVath]}
                data={(data.trend ?? []).map((m) => ({ label: monthLabel(m.month), value: Number(m.vath), display: `${formatHours(locale, m.vath)} h` }))} />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-600">{U.trendCredentials}</p>
              <ColumnChart tableSummary={U.viewTable} columns={[U.month, U.trendCredentials]}
                data={(data.trend ?? []).map((m) => ({ label: monthLabel(m.month), value: Number(m.credentials), display: formatNumber(locale, m.credentials) }))} />
            </div>
          </div>
        </Card>
        <Card title={U.topCompetencies}>
          {(data.competencies_top ?? []).length === 0 ? <p className="text-sm text-ink-500">{U.noData}</p> : (
            <HBarChart tableSummary={U.viewTable} columns={[U.competenciesCol, U.students]}
              data={(data.competencies_top ?? []).map((c) => ({ label: locale === 'es' ? c.name_es : c.name_en, value: Number(c.students), display: plural(t.counts.students, c.students) }))} />
          )}
        </Card>
        <Card title={U.participationByCareer}>
          <ParticipationBars tableSummary={U.viewTable}
            labels={{ part: U.participatingLabel, rest: U.notParticipating, category: U.careerCol, total: U.total }}
            data={(data.participation_by_career ?? []).map((r) => ({ label: r.career, total: Number(r.students), part: Number(r.participating) }))} />
        </Card>
      </div>

      {(data.companies ?? []).length > 0 && (
        <Card title={U.companiesTitle} className="mt-6">
          <ul className="grid gap-x-10 gap-y-4 md:grid-cols-2">
            {(data.companies ?? []).map((c) => (
              <li key={c.name} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-sm text-ink-500">{plural(t.counts.challenges, c.challenges)}&nbsp;· {plural(t.counts.students, c.students)}</p>
                </div>
                <span className="figure text-lg text-gold-700">{formatHours(locale, c.verified_hours)} h</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="mt-6 max-w-3xl text-[13px] text-ink-500">{U.disclaimer}</p>
      </>}
    </>
  );
}
