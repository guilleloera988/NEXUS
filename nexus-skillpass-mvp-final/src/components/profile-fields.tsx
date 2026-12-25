'use client';

import { ChevronDown } from 'lucide-react';
import { AVAILABILITY, INTERESTS } from '@/lib/constants';
import { competencyName } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { Competency, Lookups, MyUniversity, Profile } from '@/lib/types';
import { ChipGroup, Field } from './ui/form';

/** Student profile inputs shared by onboarding, which shows them in two steps (`step`), and profile editing, all at once. */
export function StudentProfileFields({ profile, lookups, declared, membership, suggested, step }: {
  profile: Profile; lookups: Lookups; declared: string[]; step?: 0 | 1;
  /** University already chosen for a new student (the one of the sign-up link). */
  suggested?: { id: string; name: string };
  /** null on databases without migration 20261103000001 (no verification there). */
  membership: MyUniversity | null;
}) {
  const { t, locale } = useI18n();
  const O = t.onboarding.student;
  const M = O.membership;
  // The current university or request stays selected, even if it is not in the list (under re-verification),
  // so saving the profile again neither withdraws a request nor drops a link.
  const current = membership?.university ?? null;
  const request = membership?.request ?? null;
  const chosen = profile.university_id ?? request?.university_id ?? suggested?.id ?? '';
  const options = lookups.universities.map((u) => ({ value: u.id, label: u.campus ? `${u.name}\u00a0· ${u.campus}` : u.name }));
  const chosenName = current?.name ?? request?.name ?? suggested?.name;
  if (chosen && chosenName && !options.some((o) => o.value === chosen)) options.unshift({ value: chosen, label: chosenName });
  const verifiedText = current?.verified_via
    ? { email_domain: M.verified_email_domain, university: M.verified_university, admin: M.verified_admin, seed: M.verified_seed, join_link: M.verified_join_link }[current.verified_via]
    : undefined;
  const status = current
    ? (verifiedText ? { tone: 'text-success-700', text: verifiedText } : null)
    : request
      ? { tone: request.status === 'pending' ? 'text-warning-700' : 'text-danger-700', text: fmt(M[request.status], { university: request.name }) }
      : null;
  const byCategory = (['technical', 'digital', 'business', 'human'] as const).map((category) => ({
    category,
    items: lookups.competencies.filter((c: Competency) => c.category === category),
  }));
  const more = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={O.headline} name="headline" defaultValue={profile.headline} placeholder={O.headlinePlaceholder} maxLength={160} className="sm:col-span-2" />
      <Field as="textarea" label={O.bio} name="bio" defaultValue={profile.bio} maxLength={1200} rows={3} className="sm:col-span-2" />
      <Field label={O.location} name="location" defaultValue={profile.location} maxLength={120} autoComplete="address-level2" />
    </div>
  );
  return (
    <>
      <div data-step={0} hidden={step === 1} className="space-y-5">
        <Field label={t.auth.fullName} name="full_name" defaultValue={profile.full_name} required maxLength={160} autoComplete="name" />
        <div>
          <Field as="select" label={O.university} name="university_id" defaultValue={chosen} placeholder={O.noUniversity} options={options} help={O.universityHelp} />
          {status && <p className={`mt-1.5 text-[15px] font-semibold ${status.tone}`}>{status.text}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label={O.career} name="career" defaultValue={profile.career} maxLength={160} />
          <Field label={O.semester} name="semester" type="number" min={1} max={20} defaultValue={profile.semester ?? ''} inputMode="numeric" />
        </div>
        {step === undefined && more}
      </div>
      <div data-step={1} hidden={step === 0} className={`space-y-7 ${step === undefined ? 'mt-7 border-t border-ink-200 pt-7' : ''}`}>
        <fieldset>
          <legend className="font-display text-lg font-bold">{O.skills}</legend>
          <p className="mb-3 text-[15px] text-ink-600">{O.skillsHelp}</p>
          <div className="space-y-4">
            {byCategory.filter((c) => c.items.length > 0).map(({ category, items }) => (
              <div key={category}>
                <p className="mb-1.5 text-sm font-semibold text-ink-600">{t.enums.category[category]}</p>
                <div className="flex flex-wrap gap-2">
                  {items.map((c) => (
                    <label key={c.id} className="cursor-pointer">
                      <input type="checkbox" name="skill_ids" value={c.id} defaultChecked={declared.includes(c.id)} className="peer sr-only" />
                      <span className="chip peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-gold-300 peer-focus-visible:ring-3 peer-focus-visible:ring-gold-400">{competencyName(locale, c)}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        <ChipGroup name="interests" legend={O.interests} help={O.interestsHelp} max={6} defaultValues={profile.interests}
          options={INTERESTS.map((key) => ({ value: key, label: t.enums.interests[key] }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field as="select" label={O.availability} name="availability" defaultValue={profile.availability}
            options={AVAILABILITY.map((a) => ({ value: a, label: t.enums.availability[a] }))} />
          <Field label={O.hoursPerWeek} name="hours_per_week" type="number" min={1} max={60} defaultValue={profile.hours_per_week ?? ''} inputMode="numeric" />
        </div>
        {step !== undefined && (
          <details className="group">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">{t.onboarding.more} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
            <div className="pt-2">{more}</div>
          </details>
        )}
      </div>
    </>
  );
}
