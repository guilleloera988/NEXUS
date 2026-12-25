import { BadgeCheck, CalendarDays, Clock, ShieldAlert, ShieldCheck, ShieldQuestion, type LucideIcon } from 'lucide-react';
import { QrCode } from '@/components/qr-code';
import { FullLogo } from '@/components/ui/brand';
import { HexIcon, ProgressBar, ScrollArea } from '@/components/ui/primitives';
import { DOT, competencyName, formatDate, formatDateTime, formatHours, formatPeriod } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { PublicCertificate } from '@/lib/types';

/** The answer to "is it real?", before anything else. */
export function VerificationBanner({ box, tone, text, Icon, title, body, checked }: { box: string; tone: 'success' | 'gold' | 'danger'; text: string; Icon: LucideIcon; title: string; body: string; checked: string }) {
  return (
    <section className={`mb-6 flex items-center gap-4 rounded-[8px] border p-5 sm:gap-5 sm:p-6 ${box}`} role="status" aria-live="polite">
      <HexIcon tone={tone} className="h-14 sm:h-16"><Icon className="size-6 sm:size-7" /></HexIcon>
      <div className="min-w-0">
        <h1 className={`text-xl font-extrabold leading-tight sm:text-2xl ${text}`}>{title}</h1>
        <p className="mt-0.5 text-ink-800">{body}</p>
        <p className="mt-0.5 text-sm text-ink-600">{checked}</p>
      </div>
    </section>
  );
}

/** Printable, verifiable hours certificate ("constancia de horas"), as public verification shows it. */
export async function HoursCertificate({ data, certificate: c, url, t, locale }: {
  data: PublicCertificate; certificate: NonNullable<PublicCertificate['certificate']>; url: string; t: Messages; locale: Locale;
}) {
  const C = t.certificate;
  const status = data.verification.status;
  const goal = c.hours_goal;
  const progress = goal ? Math.min(100, Math.round((Number(c.total_hours) * 100) / goal)) : null;
  const banner = {
    valid: { box: 'border-success-600/30 bg-success-50', tone: 'success', text: 'text-success-700', Icon: ShieldCheck, title: C.valid, body: C.validText },
    outdated: { box: 'border-warning-700/30 bg-warning-50', tone: 'gold', text: 'text-warning-700', Icon: ShieldQuestion, title: C.outdated, body: C.outdatedText },
    revoked: { box: 'border-danger-600/30 bg-danger-50', tone: 'danger', text: 'text-danger-700', Icon: ShieldAlert, title: C.revoked, body: C.revokedText },
  }[status] as { box: string; tone: 'success' | 'gold' | 'danger'; text: string; Icon: LucideIcon; title: string; body: string };
  type Row = (typeof c)['credentials'][number];
  const projectName = (cr: Row) => (cr.confidential ? t.skillpass.confidentialProject : cr.challenge_title);
  const projectOrg = (cr: Row) => (cr.confidential ? t.enums.industries[cr.industry as keyof typeof t.enums.industries] ?? cr.industry : cr.organization_name);
  const period = (cr: Row) => (cr.start_date && cr.end_date
    ? formatPeriod(locale, cr.start_date, cr.end_date)
    : fmt(C.issued, { date: formatDate(locale, cr.issued_at) }));
  return (
    <>
      <VerificationBanner box={banner.box} tone={banner.tone} text={banner.text} Icon={banner.Icon} title={banner.title} body={banner.body} checked={fmt(t.publicPages.checkedAt, { date: formatDateTime(locale, data.verification.checked_at) })} />

      <article className="card overflow-hidden" aria-labelledby="certificate-title">
        <div className="metal h-1.5" aria-hidden />
        <header className="flex flex-col gap-4 border-b border-ink-200 p-6 sm:flex-row sm:items-start sm:justify-between sm:p-8">
          <div>
            <FullLogo width={150} />
            <h2 id="certificate-title" className="mt-5 text-3xl font-extrabold">{C.title}</h2>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-mono font-bold">{data.code}</p>
            <p className="mt-1 text-sm text-ink-600">{fmt(C.issuedOn, { date: formatDate(locale, data.issued_at) })}</p>
          </div>
        </header>

        <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-ink-600">{C.certifiesThat}</p>
            <p className="mt-1 font-display text-3xl font-bold">{c.student_name}</p>
            <p className="mt-1 text-ink-600">{[c.career, c.semester ? fmt(C.semester, { n: c.semester }) : null, c.university].filter(Boolean).join(DOT)}</p>
            <p className="mt-5 max-w-xl text-lg text-ink-900">{fmt(c.credentials.length === 1 ? C.summaryOne : C.summaryMany, { hours: plural(t.counts.hours, formatHours(locale, c.total_hours)), n: c.credentials.length })}</p>
            {goal && progress !== null && (
              <div className="mt-4 max-w-md">
                <p className="mb-1 font-semibold">{fmt(C.goal, { goal: formatHours(locale, goal), university: c.university ?? '' })}</p>
                <ProgressBar value={progress} label={C.goalProgress} />
                <p className="mt-1 text-sm text-ink-600">{fmt(C.goalProgressText, { pct: progress })}</p>
              </div>
            )}
          </div>
          <div className="flex flex-col items-center gap-2">
            <QrCode value={url} size={132} label={fmt(C.qrLabel, { code: data.code })} />
            <p className="max-w-[10rem] text-center text-sm text-ink-600">{C.scanToVerify}</p>
          </div>
        </div>

        {/* Phones: one block per project. The table is for wider screens and for print. */}
        <ul className="divide-y divide-ink-200 border-t border-ink-200 sm:hidden print:hidden" aria-label={C.tableCaption}>
          {c.credentials.map((cr) => {
            const now = data.credentials_now[cr.code] ?? 'hidden';
            const competencies = cr.competencies.filter((k) => k.level >= 3).map((k) => `${competencyName(locale, k)} (${k.level})`).join(', ');
            return (
              <li key={cr.code} className="space-y-1.5 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{projectName(cr)}</p>
                    <p className="text-sm text-ink-600">{projectOrg(cr)}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums"><Clock className="size-3.5 text-gold-600" aria-hidden />{formatHours(locale, cr.verified_hours)} h</span>
                </div>
                <p className="text-sm text-ink-600">{period(cr)}</p>
                {competencies && <p className="text-sm text-ink-700">{competencies}</p>}
                <p className="text-sm"><span className="font-mono">{cr.code}</span>&nbsp;· <span className={now === 'valid' ? 'text-success-700' : 'text-danger-700'}>{C.credentialNow[now]}</span></p>
              </li>
            );
          })}
        </ul>

        <ScrollArea label={C.tableCaption} className="hidden border-t border-ink-200 sm:block print:block print:overflow-visible">
          <table className="table min-w-[640px] [&_:is(td,th):first-child]:pl-6 [&_:is(td,th):last-child]:pr-6 sm:[&_:is(td,th):first-child]:pl-8 sm:[&_:is(td,th):last-child]:pr-8">
            <caption className="sr-only">{C.tableCaption}</caption>
            <thead>
              <tr><th scope="col">{C.colProject}</th><th scope="col">{C.colPeriod}</th><th scope="col" className="text-right">{C.colHours}</th><th scope="col">{C.colCompetencies}</th><th scope="col">{C.colCredential}</th></tr>
            </thead>
            <tbody>
              {c.credentials.map((cr) => {
                const now = data.credentials_now[cr.code] ?? 'hidden';
                return (
                  <tr key={cr.code}>
                    <td>
                      <p className="font-semibold">{projectName(cr)}</p>
                      <p className="text-sm text-ink-600">{projectOrg(cr)}</p>
                    </td>
                    <td className="whitespace-nowrap text-sm">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5 text-ink-400" aria-hidden />{period(cr)}</span>
                    </td>
                    <td className="text-right font-semibold"><span className="inline-flex items-center gap-1"><Clock className="size-3.5 text-gold-600" aria-hidden />{formatHours(locale, cr.verified_hours)}</span></td>
                    <td className="text-[13px]">{cr.competencies.filter((k) => k.level >= 3).map((k) => `${competencyName(locale, k)} (${k.level})`).join(', ') || '—'}</td>
                    <td className="whitespace-nowrap">
                      <p className="font-mono text-[13px]">{cr.code}</p>
                      <p className={`text-[13px] ${now === 'valid' ? 'text-success-700' : 'text-danger-700'}`}>{C.credentialNow[now]}</p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollArea>

        <footer className="space-y-2 border-t border-ink-200 p-6 text-[13px] text-ink-600 sm:px-8">
          <p className="flex items-start gap-2"><BadgeCheck className="size-4 shrink-0 text-gold-600" aria-hidden />{C.howVerified}</p>
          <p>{fmt(C.verifyAt, { url })}</p>
          <p>{t.publicPages.notOfficial} {t.vath.disclaimer}</p>
        </footer>
      </article>
    </>
  );
}
