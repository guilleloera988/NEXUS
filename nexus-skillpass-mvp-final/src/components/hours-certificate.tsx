import { BadgeCheck, CalendarDays, Clock, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { QrCode } from '@/components/qr-code';
import { FullLogo } from '@/components/ui/brand';
import { ScrollArea } from '@/components/ui/primitives';
import { competencyName, formatDate, formatDateTime, formatHours, formatPeriod } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { PublicCertificate } from '@/lib/types';

/** Printable, verifiable hours certificate ("constancia de horas"), as public verification shows it. */
export async function HoursCertificate({ data, certificate: c, url, t, locale }: {
  data: PublicCertificate; certificate: NonNullable<PublicCertificate['certificate']>; url: string; t: Messages; locale: Locale;
}) {
  const C = t.certificate;
  const status = data.verification.status;
  const goal = c.hours_goal;
  const progress = goal ? Math.min(100, Math.round((Number(c.total_hours) * 100) / goal)) : null;
  const banner = {
    valid: { box: 'border-success-600/30 bg-success-50', icon: 'bg-success-600', text: 'text-success-700', Icon: ShieldCheck, title: C.valid, body: C.validText },
    outdated: { box: 'border-warning-700/30 bg-warning-50', icon: 'bg-warning-700', text: 'text-warning-700', Icon: ShieldQuestion, title: C.outdated, body: C.outdatedText },
    revoked: { box: 'border-danger-600/30 bg-danger-50', icon: 'bg-danger-600', text: 'text-danger-700', Icon: ShieldAlert, title: C.revoked, body: C.revokedText },
  }[status];
  type Row = (typeof c)['credentials'][number];
  const projectName = (cr: Row) => (cr.confidential ? t.skillpass.confidentialProject : cr.challenge_title);
  const projectOrg = (cr: Row) => (cr.confidential ? t.enums.industries[cr.industry as keyof typeof t.enums.industries] ?? cr.industry : cr.organization_name);
  const period = (cr: Row) => (cr.start_date && cr.end_date
    ? formatPeriod(locale, cr.start_date, cr.end_date)
    : fmt(C.issued, { date: formatDate(locale, cr.issued_at) }));
  return (
    <>
      <section className={`mb-6 flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center ${banner.box}`} role="status" aria-live="polite">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl text-white ${banner.icon}`}><banner.Icon className="size-6" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h1 className={`text-xl font-extrabold ${banner.text}`}>{banner.title}</h1>
          <p className="text-sm text-ink-700">{banner.body}</p>
          <p className="mt-1 text-xs text-ink-500">{fmt(t.publicPages.checkedAt, { date: formatDateTime(locale, data.verification.checked_at) })}</p>
        </div>
      </section>

      <article className="card overflow-hidden" aria-labelledby="certificate-title">
        <header className="flex flex-col gap-4 border-b border-ink-100 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <FullLogo width={150} />
            <p className="kicker mt-5">{C.kicker}</p>
            <h2 id="certificate-title" className="mt-1 text-2xl font-extrabold">{C.title}</h2>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-mono text-sm font-bold">{data.code}</p>
            <p className="mt-1 text-xs text-ink-500">{fmt(C.issuedOn, { date: formatDate(locale, data.issued_at) })}</p>
          </div>
        </header>

        <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-sm text-ink-600">{C.certifiesThat}</p>
            <p className="mt-1 text-2xl font-extrabold">{c.student_name}</p>
            <p className="mt-1 text-sm text-ink-600">{[c.career, c.semester ? fmt(C.semester, { n: c.semester }) : null, c.university].filter(Boolean).join(' · ')}</p>
            <p className="mt-4 text-sm text-ink-700">{fmt(c.credentials.length === 1 ? C.summaryOne : C.summaryMany, { hours: plural(t.counts.hours, formatHours(locale, c.total_hours)), n: c.credentials.length })}</p>
            {goal && progress !== null && (
              <div className="mt-4 max-w-md">
                <p className="text-sm font-semibold">{fmt(C.goal, { goal: formatHours(locale, goal), university: c.university ?? '' })}</p>
                <div className="mt-2 h-2.5 rounded-full bg-ink-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={C.goalProgress}>
                  <div className="h-2.5 rounded-full bg-gold-500" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-xs text-ink-500">{fmt(C.goalProgressText, { pct: progress })}</p>
              </div>
            )}
          </div>
          <div className="flex flex-col items-center gap-2">
            <QrCode value={url} size={132} label={fmt(C.qrLabel, { code: data.code })} />
            <p className="max-w-[10rem] text-center text-xs text-ink-500">{C.scanToVerify}</p>
          </div>
        </div>

        {/* Phones: one block per project. The table is for wider screens and for print. */}
        <ul className="divide-y divide-ink-100 border-t border-ink-100 sm:hidden print:hidden" aria-label={C.tableCaption}>
          {c.credentials.map((cr) => {
            const now = data.credentials_now[cr.code] ?? 'hidden';
            const competencies = cr.competencies.filter((k) => k.level >= 3).map((k) => `${competencyName(locale, k)} (${k.level})`).join(', ');
            return (
              <li key={cr.code} className="space-y-1.5 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{projectName(cr)}</p>
                    <p className="text-xs text-ink-500">{projectOrg(cr)}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums"><Clock className="size-3.5 text-gold-600" aria-hidden />{formatHours(locale, cr.verified_hours)} h</span>
                </div>
                <p className="text-xs text-ink-600">{period(cr)}</p>
                {competencies && <p className="text-xs text-ink-700">{competencies}</p>}
                <p className="text-xs"><span className="font-mono">{cr.code}</span> · <span className={now === 'valid' ? 'text-success-700' : 'text-danger-700'}>{C.credentialNow[now]}</span></p>
              </li>
            );
          })}
        </ul>

        <ScrollArea label={C.tableCaption} className="hidden border-t border-ink-100 sm:block print:block print:overflow-visible">
          <table className="table min-w-[640px]">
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
                      <p className="text-xs text-ink-500">{projectOrg(cr)}</p>
                    </td>
                    <td className="whitespace-nowrap text-sm">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5 text-ink-400" aria-hidden />{period(cr)}</span>
                    </td>
                    <td className="text-right font-semibold"><span className="inline-flex items-center gap-1"><Clock className="size-3.5 text-gold-600" aria-hidden />{formatHours(locale, cr.verified_hours)}</span></td>
                    <td className="text-xs">{cr.competencies.filter((k) => k.level >= 3).map((k) => `${competencyName(locale, k)} (${k.level})`).join(', ') || '—'}</td>
                    <td className="whitespace-nowrap">
                      <p className="font-mono text-xs">{cr.code}</p>
                      <p className={`text-xs ${now === 'valid' ? 'text-success-700' : 'text-danger-700'}`}>{C.credentialNow[now]}</p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollArea>

        <footer className="space-y-2 border-t border-ink-100 p-6 text-xs text-ink-500">
          <p className="flex items-start gap-2"><BadgeCheck className="size-4 shrink-0 text-gold-600" aria-hidden />{C.howVerified}</p>
          <p>{fmt(C.verifyAt, { url })}</p>
          <p>{t.publicPages.notOfficial} {t.vath.disclaimer}</p>
        </footer>
      </article>
    </>
  );
}
