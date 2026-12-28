'use client';

import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { completeOnboarding } from '@/actions/profile';
import { StudentProfileFields } from '@/components/profile-fields';
import { ActionForm, Checkbox, Field, SubmitButton } from '@/components/ui/form';
import { Alert } from '@/components/ui/primitives';
import { useSteps } from '@/components/ui/steps';
import { INDUSTRIES, ORG_SIZES, WEBSITE_PATTERN } from '@/lib/constants';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { Lookups, MyUniversity, Profile, SignupLink } from '@/lib/types';

export function OnboardingForm({ profile, lookups, declared, needsOrganization, membership, join = null }: {
  profile: Profile; lookups: Lookups; declared: string[]; needsOrganization: boolean; membership: MyUniversity | null;
  /** The university sign-up link the account came from: finishing the profile with that university chosen uses it. */
  join?: SignupLink | null;
}) {
  const { t } = useI18n();
  const O = t.onboarding;
  const role = profile.role;
  const { step: current, go, next, top, onInvalidCapture } = useSteps();
  const step = current === 0 ? 0 : 1;
  const submit = <SubmitButton className="btn-primary btn-lg" pendingLabel={t.common.saving}>{O.finish}</SubmitButton>;
  if (role === 'student') {
    return (
      <ActionForm action={completeOnboarding} className="space-y-6" onInvalidCapture={onInvalidCapture}>
        <div ref={top} className="scroll-mt-28">
          <p className="text-sm font-semibold text-gold-700" aria-live="polite">{fmt(O.stepOf, { n: step + 1 })}</p>
          <h2 className="mt-1 text-2xl font-bold">{O.student.steps[step].title}</h2>
          <p className="mt-1 text-ink-600">{O.student.steps[step].text}</p>
        </div>
        {join && <><input type="hidden" name="join" value={join.token} />{step === 0 && <Alert tone="gold">{fmt(join.autoApprove ? t.joinLink.onboardingAuto : t.joinLink.onboardingManual, { university: join.university.name })}</Alert>}</>}
        <StudentProfileFields profile={profile} lookups={lookups} declared={declared} membership={membership} suggested={join?.university} step={step} />
        <div hidden={step === 0} className="border-t border-ink-200 pt-5"><Checkbox name="open_to_opportunities" label={O.student.openToOpportunities} help={O.student.openHelp} defaultChecked={profile.open_to_opportunities} /></div>
        <div className="flex items-center justify-between gap-3 border-t border-ink-200 pt-5">
          {step === 1 ? <button type="button" className="btn-ghost" onClick={() => go(0)}><ArrowLeft className="size-4" aria-hidden /> {t.common.previous}</button> : <span />}
          {step === 0 ? <button type="button" className="btn-primary btn-lg" onClick={next}>{t.common.next} <ArrowRight className="size-4" aria-hidden /></button> : submit}
        </div>
      </ActionForm>
    );
  }
  const company = role === 'company';
  const T = company ? O.company : O.university;
  return (
    <ActionForm action={completeOnboarding} className="space-y-6">
      {(company || role === 'university') && needsOrganization ? (
        <>
          <p className="text-ink-700">{T.intro}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={T.orgName} name="organization_name" required minLength={2} maxLength={160} className="sm:col-span-2" />
            <Field label={O.company.website} name="website" type="url" placeholder="https://" maxLength={300} required={company} pattern={WEBSITE_PATTERN} help={O.company.websiteHelp} />
            {/* A company's city and industry are what its first challenge needs to be published: asked here, once. */}
            <Field label={O.company.location} name="location" maxLength={120} required={company} placeholder={O.company.locationPlaceholder} />
            <Field label={t.auth.fullName} name="full_name" defaultValue={profile.full_name} required maxLength={160} />
            <Field label={T.contactTitle} name="headline" defaultValue={profile.headline} maxLength={160} />
            {company
              ? <Field as="select" label={O.company.industry} name="industry" required placeholder={t.common.select} options={INDUSTRIES.map((i) => ({ value: i, label: t.enums.industries[i] }))} />
              : <Field label={O.university.campus} name="campus" maxLength={120} />}
          </div>
          <details className="group">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">{O.more} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
            <div className="space-y-4 pt-2">
              {company && <Field as="select" label={O.company.size} name="size" placeholder={t.common.select} options={ORG_SIZES.map((x) => ({ value: x, label: t.enums.orgSize[x] }))} />}
              <Field as="textarea" label={O.company.description} name="description" maxLength={1500} rows={3} />
              {company ? <Field as="textarea" label={O.company.needs} name="needs" maxLength={1500} rows={3} />
                : <Field as="textarea" label={O.university.programs} name="programs" help={O.university.programsHelp} rows={4} />}
            </div>
          </details>
        </>
      ) : (
        <>
          <p className="text-ink-700">{O.staff.intro}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.auth.fullName} name="full_name" defaultValue={profile.full_name} required maxLength={160} />
            <Field label={O.staff.title} name="headline" defaultValue={profile.headline} maxLength={160} />
          </div>
        </>
      )}
      <div className="flex justify-end border-t border-ink-200 pt-5">{submit}</div>
    </ActionForm>
  );
}
