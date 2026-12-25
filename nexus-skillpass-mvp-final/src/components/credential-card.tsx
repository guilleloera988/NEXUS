import type { ReactNode } from 'react';
import { BadgeCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import { DOT, competencyName, formatDate, formatHours, formatPeriod } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { PublicCredential } from '@/lib/types';
import { QrCode } from './qr-code';
import { BrandMark } from './ui/brand';

type Level = 1 | 2 | 3 | 4 | 5;

/** The verifiable credential: black with a golden edge, like a card one keeps. It says who, what, for whom and who confirmed it. */
export async function CredentialCard({ credential, holder, subtitle, verifyUrl, t, locale, actions }: {
  credential: PublicCredential; holder: string; subtitle?: string | null; verifyUrl: string; t: Messages; locale: Locale; actions?: ReactNode;
}) {
  const S = t.skillpass;
  const revoked = credential.status === 'revoked';
  const industry = credential.industry ? t.enums.industries[credential.industry as keyof typeof t.enums.industries] ?? credential.industry : '';
  const where = [credential.confidential ? industry : credential.organization_name, credential.start_date ? formatPeriod(locale, credential.start_date, credential.end_date) : ''].filter(Boolean).join(DOT);
  const facts = [
    { label: S.credentialId, value: <span className="font-mono text-[15px]">{credential.code}</span> },
    { label: S.issued, value: formatDate(locale, credential.issued_at, 'long') },
    { label: S.validatedBy, value: <>{credential.supervisor_name ?? S.confidentialValidator}{credential.supervisor_title && <span className="block text-sm font-normal text-ink-300">{credential.supervisor_title}</span>}</> },
  ];
  return (
    <article className={`negra relative overflow-hidden rounded-[10px] p-5 text-white sm:p-8 print:p-6 ${revoked ? 'bg-ink-950 ring-1 ring-ink-600' : 'canto gold-ring destello'}`}>
      <div className="panal pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2.5 font-display text-xl font-bold"><BrandMark size={38} /> <span className="tracking-wide">SKILL<span className="gold-text">PASS</span></span></p>
          <span className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-[13px] font-bold ${revoked ? 'bg-danger-700 text-white' : 'metal text-ink-950'}`}>
            {revoked ? <ShieldAlert className="size-4" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
            {revoked ? t.status.credential.revoked : t.publicPages.valid}
          </span>
        </header>

        <div className="mt-7 grid gap-7 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="font-display text-[1.75rem] font-bold leading-tight sm:text-4xl">{holder}</p>
            {subtitle && <p className="mt-1 text-ink-300">{subtitle}</p>}
            <p className="mt-6 font-display text-xl font-bold leading-snug text-gold-400 sm:text-2xl">{credential.confidential ? S.confidentialProject : credential.challenge_title}</p>
            {where && <p className="mt-0.5 text-ink-300">{where}</p>}
            <p className="mt-5 flex items-baseline gap-2.5"><span className={`figure text-5xl leading-none ${revoked ? '' : 'gold-text'}`}>{formatHours(locale, credential.verified_hours)}</span> <span className="text-lg">{S.verifiedHours.toLowerCase()}</span></p>
          </div>
          <div className="flex items-center gap-4 md:flex-col md:gap-2.5">
            <QrCode value={verifyUrl} size={156} label={fmt(S.qrAlt, { url: verifyUrl })} className="max-sm:!size-28" />
            <p className="max-w-[9.75rem] text-sm text-ink-300 md:text-center">{t.publicPages.scan}</p>
          </div>
        </div>

        {credential.competencies.length > 0 && (
          <ul className="mt-7 grid gap-x-6 gap-y-2 sm:grid-cols-2" aria-label={S.verifiedCompetencies}>
            {credential.competencies.map((c) => (
              <li key={c.slug} className="flex items-start gap-2.5 leading-snug">
                <BadgeCheck className="mt-0.5 size-4.5 shrink-0 text-gold-400" aria-hidden />
                <span><span className="font-semibold">{competencyName(locale, c)}</span> <span className="text-ink-300">· {t.rubric.levels[c.level as Level]?.label ?? c.level}</span></span>
              </li>
            ))}
          </ul>
        )}

        <div className="filo mt-7" aria-hidden />
        <dl className="grid gap-4 pt-5 sm:grid-cols-3">
          {facts.map((f) => <div key={f.label}><dt className="text-sm text-ink-300">{f.label}</dt><dd className="mt-0.5 font-semibold leading-snug">{f.value}</dd></div>)}
        </dl>
        <p className="mt-4 text-[13px] text-ink-300">{[`${S.issuer}: ${credential.issuer}`, credential.is_demo ? t.demo.badge : '', revoked && credential.revoked_at ? fmt(S.revokedOn, { date: formatDate(locale, credential.revoked_at) }) : ''].filter(Boolean).join(DOT)}</p>
        {actions && <div className="no-print mt-6 flex flex-wrap gap-2.5">{actions}</div>}
      </div>
    </article>
  );
}

/** What a credential says, in one sentence, for whoever has never seen one. */
export function credentialStory(c: PublicCredential, t: Messages, locale: Locale) {
  const P = t.publicPages;
  const hours = plural(t.counts.hours, formatHours(locale, c.verified_hours));
  if (c.confidential) return fmt(P.storyConfidential, { hours });
  const organization = c.organization_name ?? '';
  if (!c.supervisor_name) return fmt(P.storyCompany, { hours, organization });
  return fmt(P.story, { hours, organization, supervisor: c.supervisor_title ? `${c.supervisor_name}, ${c.supervisor_title}` : c.supervisor_name });
}
