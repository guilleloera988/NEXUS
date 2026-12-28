import { CalendarDays, Clock, Lock, MapPin, Scale, Shield, UserRoundCheck, Users, Wallet, type LucideIcon } from 'lucide-react';
import { DOT, competencyName, formatDate, formatHours, formatPeriod } from '@/lib/format';
import { plural, type Locale, type Messages } from '@/lib/i18n';
import type { Challenge, Competency } from '@/lib/types';

/* What somebody reads of a challenge before applying: the same on its public page (/retos/<id>) and inside (/challenges/<id>). */

type Texts = Pick<Challenge, 'problem' | 'objective' | 'description'>;
export function ChallengeTexts({ c, t }: { c: Texts; t: Messages }) {
  const D = t.challenges.detail;
  return (
    <section className="space-y-6">
      {([[D.problem, c.problem], [D.objective, c.objective], [D.about, c.description]] as const).filter(([, text]) => text).map(([title, text]) => (
        <div key={title}><h2 className="text-xl font-bold">{title}</h2><p className="mt-1.5 max-w-3xl whitespace-pre-line text-ink-800">{text}</p></div>
      ))}
    </section>
  );
}

export function ChallengeDeliverables({ items, t, locale }: { items: { title: string; description: string; due_date: string | null }[]; t: Messages; locale: Locale }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-4 text-xl font-bold">{t.challenges.detail.deliverables}</h2>
      <ol>
        {items.map((d, i) => (
          <li key={i} className="relative flex gap-4 pb-5 last:pb-0">
            {i < items.length - 1 && <span aria-hidden className="absolute left-[1.05rem] top-9 h-[calc(100%-2rem)] w-0.5 bg-gold-400" />}
            <span aria-hidden className="hex relative grid h-10 shrink-0 place-items-center bg-ink-950 font-display text-sm font-bold text-gold-400">{i + 1}</span>
            <div><p className="font-bold">{d.title}</p>{d.description && <p className="text-ink-700">{d.description}</p>}{d.due_date && <p className="mt-0.5 text-sm text-ink-500">{formatDate(locale, d.due_date)}</p>}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ChallengeCompetencies({ items, t, locale }: { items: Competency[]; t: Messages; locale: Locale }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{t.challenges.detail.competencies}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((k) => (
          <li key={k.id} className="rounded-[4px] border border-ink-200 bg-white px-3 py-2 text-[15px]"><span className="font-semibold">{competencyName(locale, k)}</span> <span className="text-ink-500">· {t.rubric.levels[(k.required_level ?? 3) as 1 | 2 | 3 | 4 | 5].label}</span></li>
        ))}
      </ul>
    </section>
  );
}

type Terms = Pick<Challenge, 'compensation_type' | 'compensation_details' | 'ip_policy' | 'publication_policy' | 'conditions'> & Partial<Pick<Challenge, 'ip_details' | 'confidentiality'>>;
export function ChallengeTerms({ c, t }: { c: Terms; t: Messages }) {
  const D = t.challenges.detail;
  const terms = [
    { icon: Wallet, label: D.compensation, value: t.enums.compensation[c.compensation_type], detail: c.compensation_details },
    { icon: Scale, label: D.ip, value: t.enums.ipPolicy[c.ip_policy], detail: c.ip_details },
    ...(c.confidentiality ? [{ icon: Lock, label: D.confidentiality, value: t.enums.confidentiality[c.confidentiality], detail: '' }] : []),
    { icon: Shield, label: D.publication, value: t.enums.publicationPolicy[c.publication_policy], detail: '' },
  ];
  return (
    <section>
      <h2 className="mb-4 text-xl font-bold">{D.terms}</h2>
      <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {terms.map((term) => (
          <li key={term.label} className="flex gap-3">
            <term.icon className="mt-0.5 size-5 shrink-0 text-gold-600" aria-hidden />
            <div><p className="text-sm text-ink-500">{term.label}</p><p className="font-semibold leading-snug text-ink-950">{term.value}</p>{term.detail && <p className="mt-0.5 text-[15px] text-ink-700">{term.detail}</p>}</div>
          </li>
        ))}
      </ul>
      {c.conditions && <p className="mt-5 max-w-3xl whitespace-pre-line border-t border-ink-200 pt-4 text-ink-800">{c.conditions}</p>}
    </section>
  );
}

type Facts = Pick<Challenge, 'start_date' | 'end_date' | 'duration_weeks' | 'estimated_vath' | 'modality' | 'location'>;
export interface Fact { icon: LucideIcon; label: string; value: string }
/** When, how much and where; `places` and `supervisor` are added by whoever knows them. */
export function challengeFacts(c: Facts, t: Messages, locale: Locale, { places, supervisor }: { places?: string; supervisor?: string } = {}): Fact[] {
  const D = t.challenges.detail;
  return [
    { icon: CalendarDays, label: D.dates, value: c.start_date ? formatPeriod(locale, c.start_date, c.end_date) : t.common.notSet },
    { icon: Clock, label: t.challenges.duration, value: `${plural(t.counts.weeks, c.duration_weeks)}\u00a0· ${formatHours(locale, c.estimated_vath)} ${t.challenges.estimated}` },
    { icon: MapPin, label: t.challenges.modality, value: [t.enums.modality[c.modality], c.location].filter(Boolean).join(DOT) },
    ...(places ? [{ icon: Users, label: t.challenges.participants, value: places }] : []),
    ...(supervisor ? [{ icon: UserRoundCheck, label: D.supervisor, value: supervisor }] : []),
  ];
}

export function FactList({ facts }: { facts: Fact[] }) {
  return (
    <dl className="space-y-4">
      {facts.map((f) => (
        <div key={f.label} className="relative pl-8"><dt className="text-sm text-ink-500"><f.icon className="absolute left-0 top-0.5 size-5 text-gold-600" aria-hidden />{f.label}</dt><dd className="font-semibold leading-snug">{f.value}</dd></div>
      ))}
    </dl>
  );
}
