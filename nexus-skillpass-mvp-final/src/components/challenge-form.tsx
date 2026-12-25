'use client';

import { useId, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { saveChallenge } from '@/actions/challenges';
import { COMPENSATION_TYPES, CONFIDENTIALITY, INDUSTRIES, INTERESTS, IP_POLICIES, MODALITIES, PUBLICATION_POLICIES, UNPAID_VATH_LIMIT } from '@/lib/constants';
import { missingForPublish, type PublishRequirement } from '@/lib/challenge-readiness';
import { CHALLENGE_TEMPLATES, endOf, suggestedStart, type ChallengeTemplate } from '@/lib/challenge-templates';
import { competencyName, headline, localToday } from '@/lib/format';
import { useI18n } from '@/lib/i18n/client';
import type { Challenge, Competency, Deliverable } from '@/lib/types';
import { FieldBox, FormFeedback, SubmitButton, useFormAction } from './ui/form';
import { useSteps } from './ui/steps';
import { Alert } from './ui/primitives';

type Values = {
  title: string; summary: string; description: string; problem: string; objective: string; industry: string; tags: string[];
  target_careers: string; modality: string; location: string; duration_weeks: string; start_date: string; end_date: string;
  max_participants: string; estimated_vath: string; supervisor_id: string; conditions: string; compensation_type: string;
  compensation_details: string; ip_policy: string; ip_details: string; confidentiality: string; publication_policy: string;
};

function Section({ title, children, note, text }: { title: string; children: ReactNode; note?: string; text?: string }) {
  return (
    <fieldset className="card card-pad">
      <legend className="sr-only">{note ? `${title} (${note})` : title}</legend>
      <h2 className="text-lg font-bold" aria-hidden>{title}</h2>
      {text && <p className="mt-0.5 text-[15px] text-ink-600">{text}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </fieldset>
  );
}

function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden"><ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /> {title}</summary>
      <div className="space-y-4 pt-2">{children}</div>
    </details>
  );
}

type EditorProps = { field: keyof Values; label: string; value: string; onChange: (v: string) => void; required?: boolean; help?: string };

function Input({ field, label, value, onChange, required, help, type = 'text', ...rest }: EditorProps & {
  type?: string; min?: number; max?: number; step?: number; minLength?: number; maxLength?: number; placeholder?: string;
}) {
  return (
    <FieldBox label={label} required={required} help={help}>
      {(control) => <input {...control} data-field={field} className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />}
    </FieldBox>
  );
}

function Area({ field, label, value, onChange, required, rows = 3, help, ...rest }: EditorProps & { rows?: number; minLength?: number; maxLength?: number }) {
  return (
    <FieldBox label={label} required={required} help={help}>
      {(control) => <textarea {...control} data-field={field} className="textarea" value={value} onChange={(e) => onChange(e.target.value)} rows={rows} {...rest} />}
    </FieldBox>
  );
}

function Select({ field, label, value, onChange, options, required, help, placeholder }: EditorProps & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <FieldBox label={label} required={required} help={help}>
      {(control) => (
        <select {...control} data-field={field} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </FieldBox>
  );
}

/** Which step of the form holds each thing a published challenge needs. */
const STEP_OF: Record<PublishRequirement, number> = { summary: 0, description: 0, industry: 0, deliverables: 1, competencies: 1, location: 2, start_date: 2, supervisor_id: 2, conditions: 2 };

export function ChallengeForm({ organizationId, organizationVerified, organization, challenge, competencies: initialCompetencies, deliverables: initialDeliverables, catalog, supervisors, competenciesLocked = false, startAt = 0 }: {
  organizationId: string; organizationVerified: boolean; challenge?: Challenge; competencies?: Competency[]; deliverables?: Deliverable[];
  /** What a new challenge takes from the company, so that nobody types it again. */
  organization?: { industry?: string | null; location?: string | null };
  /** Applicants were scored against these competencies, so they no longer change (security review R-3). */
  competenciesLocked?: boolean;
  /** Step to open first, for links that lead to one thing (the dates). */
  startAt?: number;
  catalog: Competency[]; supervisors: { user_id: string; full_name: string; member_role: string }[];
}) {
  const { t, locale } = useI18n();
  const F = t.challenges.fields;
  const S = t.challenges.sections;
  const W = t.challenges.wizard;
  const [state, form] = useFormAction(saveChallenge);
  const [start] = useState(() => suggestedStart(localToday()));
  // Whoever the team has as its only supervisor, or its only member, is most likely the one.
  const named = supervisors.filter((x) => x.member_role === 'supervisor');
  const likely = named.length === 1 ? named[0] : supervisors.length === 1 ? supervisors[0] : undefined;
  const [v, setV] = useState<Values>({
    title: challenge?.title ?? '', summary: challenge?.summary ?? '', description: challenge?.description ?? '', problem: challenge?.problem ?? '',
    objective: challenge?.objective ?? '', industry: challenge?.industry ?? organization?.industry ?? '', tags: challenge?.tags ?? [],
    target_careers: (challenge?.target_careers ?? []).join(', '), modality: challenge?.modality ?? 'hybrid', location: challenge?.location ?? organization?.location ?? '',
    duration_weeks: String(challenge?.duration_weeks ?? 6), start_date: challenge ? challenge.start_date ?? '' : start, end_date: challenge ? challenge.end_date ?? '' : endOf(start, 6),
    max_participants: String(challenge?.max_participants ?? 3), estimated_vath: String(challenge?.estimated_vath ?? 40),
    supervisor_id: challenge?.supervisor_id ?? (challenge ? '' : likely?.user_id ?? ''), conditions: challenge?.conditions ?? '', compensation_type: challenge?.compensation_type ?? 'stipend',
    compensation_details: challenge?.compensation_details ?? '', ip_policy: challenge?.ip_policy ?? 'to_be_agreed', ip_details: challenge?.ip_details ?? '',
    confidentiality: challenge?.confidentiality ?? 'public', publication_policy: challenge?.publication_policy ?? 'public_allowed',
  });
  const [comps, setComps] = useState<{ competency_id: string; required_level: number }[]>(
    (initialCompetencies ?? []).map((c) => ({ competency_id: c.id, required_level: c.required_level ?? 3 })),
  );
  const [dels, setDels] = useState<{ id: string | null; title: string; description: string; due_date: string }[]>(
    (initialDeliverables ?? []).map((d) => ({ id: d.id, title: d.title, description: d.description, due_date: d.due_date ?? '' })),
  );
  const [template, setTemplate] = useState<string | null>(null);
  const { step, setStep, go, next, top, onInvalidCapture } = useSteps(startAt);
  const set = (key: keyof Values) => (value: string) => setV((prev) => ({ ...prev, [key]: value }));
  // The end follows the start and the length until somebody chooses another one.
  const setSchedule = (change: Partial<Pick<Values, 'start_date' | 'duration_weeks'>>) => setV((prev) => {
    const next = { ...prev, ...change };
    const weeks = Number(next.duration_weeks);
    const followed = !prev.end_date || (prev.start_date !== '' && prev.end_date === endOf(prev.start_date, Number(prev.duration_weeks)));
    return followed && next.start_date && weeks >= 1 && weeks <= 52 ? { ...next, end_date: endOf(next.start_date, weeks) } : next;
  });
  const applyTemplate = (x: ChallengeTemplate) => {
    const text = x.text[locale];
    setTemplate(x.id);
    setV((prev) => ({
      ...prev, title: text.title, problem: text.problem, objective: text.objective, description: text.description, conditions: text.conditions, summary: '', tags: x.tags,
      duration_weeks: String(x.weeks), estimated_vath: String(x.hours), max_participants: String(x.participants), end_date: prev.start_date ? endOf(prev.start_date, x.weeks) : prev.end_date,
    }));
    setComps(x.competencies.flatMap(([slug, level]) => { const c = catalog.find((k) => k.slug === slug); return c ? [{ competency_id: c.id, required_level: level }] : []; }));
    setDels(text.deliverables.map((d, i) => ({ id: null, ...d, due_date: v.start_date ? endOf(v.start_date, x.due[i]) : '' })));
  };
  // One line about the challenge, for the list: the objective says it unless somebody writes another.
  const summary = v.summary.trim() || (v.objective.trim() ? headline(v.objective, 160) : '');
  const payload = useMemo(() => JSON.stringify({
    ...v, summary, id: challenge?.id ?? null, organization_id: organizationId,
    target_careers: v.target_careers.split(',').map((x) => x.trim()).filter(Boolean),
    competencies: comps.filter((c) => c.competency_id), deliverables: dels.filter((d) => d.title.trim()),
  }), [v, summary, comps, dels, challenge?.id, organizationId]);
  const unpaidOver = v.compensation_type === 'none' && Number(v.estimated_vath) > UNPAID_VATH_LIMIT;
  // Drafts may be incomplete; publishing (and editing a challenge that is no longer a draft) needs every
  // item of src/lib/challenge-readiness.ts, which the database checks too.
  const strict = !!challenge && challenge.status !== 'draft';
  const missing = missingForPublish({ ...v, summary }, { competencies: comps.filter((c) => c.competency_id).length, deliverables: dels.filter((d) => d.title.trim()).length });
  const missingId = useId();
  const needsLocation = v.modality !== 'remote';
  const available = (current: string) => catalog.filter((c) => c.id === current || !comps.some((x) => x.competency_id === c.id));
  const last = W.steps.length - 1;
  // The lists have no single field to point at: a refusal about them at least brings their step back.
  const [answered, setAnswered] = useState(state.at);
  if (state.at !== answered) {
    setAnswered(state.at);
    if (!state.ok && /^(deliverables|competencies)\b/.test(state.field ?? '')) setStep(1);
  }

  return (
    <form {...form} onInvalidCapture={onInvalidCapture} className="mx-auto max-w-3xl">
      <input type="hidden" name="payload" value={payload} />
      <div ref={top} className="scroll-mt-20" />
      <ol aria-label={W.label} className="mb-7 flex">
        {W.steps.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            {i > 0 && <span aria-hidden className={`absolute right-1/2 top-5 h-0.5 w-full -translate-y-1/2 ${i <= step ? 'bg-gold-400' : 'bg-ink-200'}`} />}
            <button type="button" disabled={i > step && !challenge} onClick={() => go(i)} className="relative flex flex-col items-center gap-2 disabled:cursor-default">
              <span aria-hidden className={`hex relative z-[1] grid h-10 place-items-center font-display text-sm font-bold ${i <= step ? 'bg-gold-400 text-ink-950' : 'bg-ink-200 text-ink-600'}`}>{i < step ? <Check className="size-4.5" strokeWidth={3} /> : i + 1}</span>
              <span className={`text-sm ${i === step ? 'font-bold text-ink-950' : 'text-ink-600'}`}>{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <div data-step={0} hidden={step !== 0} className="space-y-6">
        {!challenge && (
          <section aria-labelledby="ejemplos">
            <h2 id="ejemplos" className="text-lg font-bold">{W.templatesTitle}</h2>
            <p className="mb-3 mt-0.5 text-[15px] text-ink-600">{W.templatesText}</p>
            <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {CHALLENGE_TEMPLATES.map((x) => {
                const on = template === x.id;
                return (
                  <li key={x.id}>
                    <button type="button" aria-pressed={on} onClick={() => applyTemplate(x)}
                      className={`flex h-full w-full flex-col items-start rounded-[6px] border p-4 text-left transition ${on ? 'border-ink-950 bg-ink-950 text-white' : 'border-ink-200 bg-white hover:border-gold-500 hover:bg-gold-50'}`}>
                      <span className={`block font-display text-[17px] font-bold leading-snug ${on ? 'text-gold-400' : 'text-ink-950'}`}>{x.text[locale].name}</span>
                      <span className={`mt-1 block text-sm leading-snug ${on ? 'text-ink-300' : 'text-ink-600'}`}>{x.text[locale].hint}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <Section title={S.basics}>
          <Input field="title" label={F.title} value={v.title} onChange={set('title')} required minLength={3} maxLength={160} />
          <Area field="problem" label={F.problem} value={v.problem} onChange={set('problem')} required rows={3} minLength={10} maxLength={3000} help={F.problemHelp} />
          <Area field="objective" label={F.objective} value={v.objective} onChange={set('objective')} required rows={2} minLength={10} maxLength={2000} help={F.objectiveHelp} />
          <Area field="description" label={F.description} value={v.description} onChange={set('description')} rows={3} maxLength={4000} required={strict} help={F.descriptionHelp} />
          <Select field="industry" label={F.industry} value={v.industry} onChange={set('industry')} placeholder={t.common.select} options={INDUSTRIES.map((i) => ({ value: i, label: t.enums.industries[i] }))} required={strict} />
          <More title={W.more}>
            <Input field="summary" label={F.summary} value={v.summary} onChange={set('summary')} maxLength={400} placeholder={summary} help={F.summaryHelp} />
            <Input field="target_careers" label={F.targetCareers} value={v.target_careers} onChange={set('target_careers')} help={F.targetCareersHelp} />
            <fieldset>
              <legend className="label">{F.tags}</legend>
              <div className="flex flex-wrap gap-2">
                {INTERESTS.map((key) => {
                  const on = v.tags.includes(key);
                  return (
                    <button key={key} type="button" aria-pressed={on} onClick={() => setV((p) => ({ ...p, tags: on ? p.tags.filter((x) => x !== key) : [...p.tags, key].slice(0, 8) }))} className={`chip ${on ? 'chip-active' : ''}`}>
                      {t.enums.interests[key]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </More>
        </Section>
      </div>

      <div data-step={1} hidden={step !== 1} className="space-y-6">
        <Section title={S.deliverables} text={S.deliverablesText} note={strict ? t.challenges.requiredNote : undefined}>
          <ul className="space-y-3">
            {dels.map((d, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-[6px] border border-ink-200 p-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
                <div>
                  <label className="sr-only" htmlFor={`del-t-${i}`}>{F.deliverableTitle}</label>
                  <input id={`del-t-${i}`} className="input font-semibold" placeholder={F.deliverableTitle} value={d.title} minLength={2} maxLength={160} onChange={(e) => setDels((p) => p.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                </div>
                <button type="button" className="btn-ghost px-3 sm:order-3" onClick={() => setDels((p) => p.filter((_, j) => j !== i))} aria-label={`${t.common.remove}: ${d.title || F.deliverableTitle}`}><Trash2 className="size-4" aria-hidden /></button>
                <div className="max-sm:col-span-2 sm:order-2">
                  <label className="sr-only" htmlFor={`del-due-${i}`}>{F.dueDate}</label>
                  <input id={`del-due-${i}`} type="date" className="input" value={d.due_date} onChange={(e) => setDels((p) => p.map((x, j) => (j === i ? { ...x, due_date: e.target.value } : x)))} />
                </div>
                <div className="col-span-full sm:order-4">
                  <label className="sr-only" htmlFor={`del-d-${i}`}>{F.deliverableDescription}</label>
                  <textarea id={`del-d-${i}`} className="textarea field-sizing-content min-h-11 sm:max-h-40" rows={2} placeholder={F.deliverableDescription} value={d.description} maxLength={1000} onChange={(e) => setDels((p) => p.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                </div>
              </li>
            ))}
          </ul>
          {dels.length < 12 && (
            <button type="button" className="btn-outline btn-sm" onClick={() => setDels((p) => [...p, { id: null, title: '', description: '', due_date: '' }])}><Plus className="size-4" aria-hidden /> {F.addDeliverable}</button>
          )}
        </Section>

        <Section title={S.competencies} text={S.competenciesText} note={strict ? t.challenges.requiredNote : undefined}>
          {competenciesLocked && <Alert tone="info">{F.competenciesLocked}</Alert>}
          <ul className="space-y-2">
            {comps.map((c, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_15rem_auto]">
                <label className="sr-only" htmlFor={`comp-${i}`}>{t.challenges.competency}</label>
                <select id={`comp-${i}`} className="select max-sm:col-span-2" value={c.competency_id} disabled={competenciesLocked} onChange={(e) => setComps((p) => p.map((x, j) => (j === i ? { ...x, competency_id: e.target.value } : x)))}>
                  <option value="">{t.common.select}</option>
                  {available(c.competency_id).map((k) => <option key={k.id} value={k.id}>{competencyName(locale, k)}&nbsp;· {t.enums.category[k.category]}</option>)}
                </select>
                <label className="sr-only" htmlFor={`lvl-${i}`}>{F.requiredLevel}</label>
                <select id={`lvl-${i}`} className="select" value={c.required_level} disabled={competenciesLocked} onChange={(e) => setComps((p) => p.map((x, j) => (j === i ? { ...x, required_level: Number(e.target.value) } : x)))}>
                  {([1, 2, 3, 4, 5] as const).map((l) => <option key={l} value={l}>{l}&nbsp;· {t.rubric.levels[l].label}</option>)}
                </select>
                {!competenciesLocked && <button type="button" className="btn-ghost px-3" onClick={() => setComps((p) => p.filter((_, j) => j !== i))} aria-label={t.common.remove}><Trash2 className="size-4" aria-hidden /></button>}
              </li>
            ))}
          </ul>
          {comps.length < 10 && !competenciesLocked && (
            <button type="button" className="btn-outline btn-sm" onClick={() => setComps((p) => [...p, { competency_id: '', required_level: 3 }])}><Plus className="size-4" aria-hidden /> {F.addCompetency}</button>
          )}
          <Input field="estimated_vath" label={F.estimatedVath} value={v.estimated_vath} onChange={set('estimated_vath')} type="number" min={1} max={1000} step={1} required help={F.estimatedVathHelp} />
        </Section>
      </div>

      <div data-step={2} hidden={step !== 2} className="space-y-6">
        {missing.length > 0 && (
          <div id={missingId} className={`rounded-[4px] border px-4 py-3 text-[15px] ${strict ? 'border-danger-600/25 bg-danger-50 text-danger-700' : 'border-gold-400 bg-gold-50 text-ink-800'}`}>
            <p className="font-bold">{strict ? t.challenges.keepMissing : t.challenges.publishMissing}</p>
            <ul className="mt-1 flex flex-wrap gap-x-4">
              {missing.map((key) => <li key={key}><button type="button" onClick={() => go(STEP_OF[key])} className="min-h-8 underline decoration-gold-500 underline-offset-4 first-letter:uppercase">{t.challenges.needs[key]}</button></li>)}
            </ul>
          </div>
        )}
        <Section title={S.logistics}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Input field="start_date" label={F.startDate} value={v.start_date} onChange={(x) => setSchedule({ start_date: x })} type="date" required={strict} />
            <Input field="duration_weeks" label={F.durationWeeks} value={v.duration_weeks} onChange={(x) => setSchedule({ duration_weeks: x })} type="number" min={1} max={52} required />
            <Input field="end_date" label={F.endDate} value={v.end_date} onChange={set('end_date')} type="date" required={strict} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select field="modality" label={F.modality} value={v.modality} onChange={set('modality')} options={MODALITIES.map((m) => ({ value: m, label: t.enums.modality[m] }))} required />
            {needsLocation && <Input field="location" label={F.location} value={v.location} onChange={set('location')} maxLength={120} required={strict} />}
            <Input field="max_participants" label={F.maxParticipants} value={v.max_participants} onChange={set('max_participants')} type="number" min={1} max={50} required />
            <Select field="supervisor_id" label={F.supervisor} value={v.supervisor_id} onChange={set('supervisor_id')} placeholder={t.common.select} help={F.supervisorHelp} required={strict}
              options={supervisors.map((x) => ({ value: x.user_id, label: `${x.full_name}\u00a0· ${t.enums.memberRole[x.member_role as keyof typeof t.enums.memberRole] ?? x.member_role}` }))} />
          </div>
        </Section>

        <Section title={S.terms} text={S.termsText}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select field="compensation_type" label={F.compensationType} value={v.compensation_type} onChange={set('compensation_type')} options={COMPENSATION_TYPES.map((c) => ({ value: c, label: t.enums.compensation[c] }))} required />
            <Input field="compensation_details" label={F.compensationDetails} value={v.compensation_details} onChange={set('compensation_details')} maxLength={600} />
          </div>
          {v.compensation_type === 'none' && <Alert tone={unpaidOver ? 'danger' : 'info'}>{t.challenges.fairWork}</Alert>}
          <Area field="conditions" label={F.conditions} value={v.conditions} onChange={set('conditions')} rows={2} maxLength={2000} required={strict} help={F.conditionsHelp} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select field="ip_policy" label={F.ipPolicy} value={v.ip_policy} onChange={set('ip_policy')} options={IP_POLICIES.map((c) => ({ value: c, label: t.enums.ipPolicy[c] }))} required />
            <Select field="confidentiality" label={F.confidentiality} value={v.confidentiality} onChange={set('confidentiality')} options={CONFIDENTIALITY.map((c) => ({ value: c, label: t.enums.confidentiality[c] }))} required />
            <Select field="publication_policy" label={F.publicationPolicy} value={v.publication_policy} onChange={set('publication_policy')} options={PUBLICATION_POLICIES.map((c) => ({ value: c, label: t.enums.publicationPolicy[c] }))} required />
            <Input field="ip_details" label={F.ipDetails} value={v.ip_details} onChange={set('ip_details')} maxLength={1500} />
          </div>
        </Section>
      </div>

      <FormFeedback state={state} t={t} />
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 flex items-center gap-2 border-t border-ink-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-[8px] sm:border lg:bottom-0">
        {step > 0 && <button type="button" className="btn-ghost px-3" onClick={() => go(step - 1)}><ArrowLeft className="size-4" aria-hidden /> <span className="max-sm:sr-only">{W.back}</span></button>}
        <span className="flex-1" />
        <SubmitButton className={challenge && step === last ? 'btn-primary' : 'btn-outline'} name="publish" value="draft" disabled={unpaidOver || (strict && missing.length > 0)}
          describedBy={strict && missing.length > 0 ? missingId : undefined}>{challenge ? t.challenges.saveChanges : t.challenges.saveDraft}</SubmitButton>
        {step < last ? <button type="button" className="btn-primary" onClick={next}>{W.next} <ArrowRight className="size-4" aria-hidden /></button>
          : !challenge && organizationVerified && (
            <SubmitButton className="btn-primary" name="publish" value="recruiting" disabled={unpaidOver || missing.length > 0}
              describedBy={missing.length > 0 ? missingId : undefined}>{t.challenges.publishNow}</SubmitButton>
          )}
      </div>
    </form>
  );
}
