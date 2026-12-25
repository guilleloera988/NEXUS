'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ExternalLink, FileText, MessageSquarePlus } from 'lucide-react';
import { completeValidation } from '@/actions/validation';
import { DOT, competencyName, formatBytes, formatDate, formatHours, sameText } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { ValidationDetail } from '@/lib/types';
import { FormFeedback, SubmitButton, useFormAction } from './ui/form';
import { Alert, HexIcon, StatusBadge } from './ui/primitives';

type Level = 1 | 2 | 3 | 4 | 5;
type VathDecision = { decision: 'verify' | 'adjust' | 'reject'; verified_hours: string; comment: string };
type EvidenceDecision = { decision: 'approve' | 'request_changes' | 'reject'; comment: string };

/** The three things one can say about a piece of work. */
function Decision<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; tone: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-[4px] bg-ink-100 p-1 max-sm:w-full">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-[3px] px-3 text-[13px] font-bold leading-tight transition max-sm:flex-1 max-sm:px-1.5 ${value === o.value ? o.tone : 'text-ink-700 hover:bg-ink-200'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Asked for when something is not right; offered, folded, when it is. */
function Comment({ label, value, onChange, required, maxLength = 2000 }: { label: string; value: string; onChange: (v: string) => void; required?: boolean; maxLength?: number }) {
  const { t } = useI18n();
  const D = t.validations.detail;
  const [open, setOpen] = useState(false);
  if (!required && !open && !value) return <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"><MessageSquarePlus className="size-4" aria-hidden /> {D.addComment}</button>;
  return <input className="input" aria-label={label} placeholder={required ? D.commentRequired : D.comment} value={value} maxLength={maxLength} autoFocus={open && !value} onChange={(e) => onChange(e.target.value)} />;
}

function Step({ id, n, title, text, children }: { id: string; n: number; title: string; text?: string; children: ReactNode }) {
  return (
    <section className="card" aria-labelledby={id}>
      <div className="px-5 pb-1 pt-5 sm:px-6 sm:pt-6"><h2 id={id} className="text-xl font-bold">{n}. {title}</h2>{text && <p className="mt-1 text-[15px] text-ink-600">{text}</p>}</div>
      {children}
    </section>
  );
}

export function ValidationReview({ data }: { data: ValidationDetail }) {
  const { t, locale } = useI18n();
  const D = t.validations.detail;
  const [state, form] = useFormAction(completeValidation);
  const pendingVath = data.vath.filter((v) => v.status === 'submitted');
  const pendingEvidence = data.evidence.filter((e) => e.in_request && e.status === 'submitted');
  const [vath, setVath] = useState<Record<string, VathDecision>>(() => Object.fromEntries(pendingVath.map((v) => [v.id, { decision: 'verify', verified_hours: String(v.submitted_hours), comment: '' }])));
  const [evidence, setEvidence] = useState<Record<string, EvidenceDecision>>(() => Object.fromEntries(pendingEvidence.map((e) => [e.id, { decision: 'approve', comment: '' }])));
  const [levels, setLevels] = useState<Record<string, { level: number | null; comment: string }>>(() => Object.fromEntries(data.competencies.map((c) => [c.id, { level: null, comment: '' }])));
  const [summary, setSummary] = useState('');
  const [issue, setIssue] = useState(false);

  const totalSubmitted = pendingVath.reduce((a, v) => a + Number(v.submitted_hours), 0);
  const totalVerified = pendingVath.reduce((a, v) => {
    const d = vath[v.id];
    return a + (d.decision === 'verify' ? Number(v.submitted_hours) : d.decision === 'adjust' ? Number(d.verified_hours || 0) : 0);
  }, 0);
  const assessedCount = Object.values(levels).filter((l) => l.level !== null).length;
  const canIssue = (Number(data.assignment.verified_hours) + totalVerified) > 0 && (data.assignment.assessed_competencies + assessedCount) > 0 && data.assignment.status === 'active';

  const payload = useMemo(() => JSON.stringify({
    request_id: data.request.id,
    vath: pendingVath.map((v) => ({ id: v.id, decision: vath[v.id].decision, comment: vath[v.id].comment, ...(vath[v.id].decision === 'adjust' ? { verified_hours: Number(vath[v.id].verified_hours) } : {}) })),
    evidence: pendingEvidence.map((e) => ({ id: e.id, ...evidence[e.id] })),
    competencies: Object.entries(levels).filter(([, l]) => l.level !== null).map(([id, l]) => ({ competency_id: id, level: l.level, comment: l.comment })),
    summary_comment: summary,
    issue_credential: issue && canIssue,
  }), [data.request.id, pendingVath, pendingEvidence, vath, evidence, levels, summary, issue, canIssue]);

  if (state.ok) {
    return (
      <Alert tone="success" title={D.completed}>
        {state.data?.outcome && <p>{t.validations.detail.decisions}: {t.status.outcome[state.data.outcome as keyof typeof t.status.outcome]}</p>}
        {state.data?.credential_code && <p className="mt-1 font-semibold">{fmt(t.workspace.validation.credentialIssued, { code: String(state.data.credential_code) })}</p>}
      </Alert>
    );
  }

  return (
    <form {...form} className="space-y-6">
      <input type="hidden" name="payload" value={payload} />

      <Step id="step1" n={1} title={D.step1} text={pendingEvidence.length > 0 ? D.step1Text : undefined}>
        <ul className="divide-y divide-ink-200">
          {data.evidence.map((e) => {
            const d = evidence[e.id];
            const open = 'flex min-w-0 flex-1 items-start gap-3.5';
            const about = (
              <>
                <HexIcon className="h-11" tone={d ? 'dark' : 'neutral'}>{e.has_file ? <FileText className="size-4.5" /> : <ExternalLink className="size-4.5" />}</HexIcon>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug underline decoration-gold-400 decoration-2 underline-offset-4">{e.title}</span>
                  <span className="mt-0.5 block text-sm text-ink-600">{[t.enums.evidenceKind[e.kind], e.size_bytes ? formatBytes(e.size_bytes) : '', e.deliverable_title, e.version > 1 ? fmt(D.version, { n: e.version }) : ''].filter(Boolean).join(DOT)}</span>
                </span>
              </>
            );
            return (
              <li key={e.id} className="space-y-3 px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {e.has_file ? <a className={open} href={`/api/evidence/${e.id}/file`} target="_blank" rel="noopener">{about}</a> : e.url ? <a className={open} href={e.url} target="_blank" rel="noopener noreferrer nofollow">{about}</a> : <span className={open}>{about}</span>}
                  {!d && <StatusBadge status={e.status} label={t.status.evidence[e.status]} />}
                </div>
                {e.description && !sameText(e.description, e.title) && <p className="max-w-3xl whitespace-pre-line text-[15px] text-ink-800">{e.description}</p>}
                {d && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                    <Decision label={e.title} value={d.decision} onChange={(decision) => setEvidence((p) => ({ ...p, [e.id]: { ...p[e.id], decision } }))}
                      options={[{ value: 'approve', label: D.approve, tone: 'bg-success-600 text-white' }, { value: 'request_changes', label: D.requestChanges, tone: 'bg-warning-700 text-white' }, { value: 'reject', label: D.reject, tone: 'bg-danger-700 text-white' }]} />
                    <div className="min-w-0 flex-1"><Comment label={`${D.comment}: ${e.title}`} required={d.decision !== 'approve'} value={d.comment} onChange={(comment) => setEvidence((p) => ({ ...p, [e.id]: { ...p[e.id], comment } }))} /></div>
                  </div>
                )}
              </li>
            );
          })}
          {data.evidence.length === 0 && <li className="px-5 py-4 text-ink-600 sm:px-6">—</li>}
        </ul>
      </Step>

      {pendingVath.length > 0 && (
        <Step id="step2" n={2} title={D.step2} text={D.step2Text}>
          <ul className="divide-y divide-ink-200">
            {pendingVath.map((v) => {
              const d = vath[v.id];
              // The single form gives the entry and its evidence the same title: it is not said twice.
              const linked = v.evidence_ids.map((id) => data.evidence.find((e) => e.id === id)?.title).filter((title) => title && !sameText(title, v.activity)).join(', ');
              return (
                <li key={v.id} className="space-y-3 px-5 py-4 sm:px-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{v.activity}</p>
                      <p className="mt-0.5 text-sm text-ink-600">{[formatDate(locale, v.activity_date), linked].filter(Boolean).join(DOT)}</p>
                      {v.description && !sameText(v.description, v.activity) && <p className="mt-1.5 max-w-3xl whitespace-pre-line text-[15px] text-ink-800">{v.description}</p>}
                    </div>
                    <p className="figure shrink-0 text-2xl">{formatHours(locale, v.submitted_hours)} h</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                    <Decision label={v.activity} value={d.decision} onChange={(decision) => setVath((p) => ({ ...p, [v.id]: { ...p[v.id], decision } }))}
                      options={[{ value: 'verify', label: D.verify, tone: 'bg-success-600 text-white' }, { value: 'adjust', label: D.adjust, tone: 'bg-warning-700 text-white' }, { value: 'reject', label: D.reject, tone: 'bg-danger-700 text-white' }]} />
                    {d.decision === 'adjust' && (
                      <label className="flex items-center gap-2 text-sm font-semibold">{D.verifiedHours}
                        <input className="input !w-24" type="number" min={0} max={Number(v.submitted_hours) - 0.25} step={0.25} value={d.verified_hours}
                          onChange={(e) => setVath((p) => ({ ...p, [v.id]: { ...p[v.id], verified_hours: e.target.value } }))} />
                      </label>
                    )}
                    <div className="min-w-0 flex-1"><Comment label={`${D.comment}: ${v.activity}`} required={d.decision !== 'verify'} value={d.comment} onChange={(comment) => setVath((p) => ({ ...p, [v.id]: { ...p[v.id], comment } }))} /></div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-ink-200 px-5 py-4 text-right sm:px-6">{fmt(D.hoursTotal, { verified: formatHours(locale, totalVerified), submitted: formatHours(locale, totalSubmitted) })}</p>
        </Step>
      )}

      <Step id="step3" n={pendingVath.length > 0 ? 3 : 2} title={D.step3} text={D.assessHelp}>
        <ul className="divide-y divide-ink-200">
          {data.competencies.map((c) => {
            const { level, comment } = levels[c.id];
            const name = competencyName(locale, c);
            const setLevel = (next: number | null) => setLevels((p) => ({ ...p, [c.id]: { ...p[c.id], level: next } }));
            return (
              <li key={c.id} className="px-5 py-4 sm:px-6">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{name}</p>
                    <p className="mt-0.5 text-sm text-ink-600">{level === null ? (c.previous_level ? fmt(D.previousLevel, { level: t.rubric.levels[c.previous_level as Level].label }) : D.notObserved) : <><span className="font-semibold text-ink-900">{t.rubric.levels[level as Level].label}.</span> {t.rubric.levels[level as Level].hint} <button type="button" onClick={() => setLevel(null)} className="font-semibold underline underline-offset-4">{D.skip}</button></>}</p>
                  </div>
                  <div role="radiogroup" aria-label={name} className="flex shrink-0 items-center gap-1.5">
                    {([1, 2, 3, 4, 5] as const).map((l) => (
                      <button key={l} type="button" role="radio" aria-checked={level === l} aria-label={`${l} · ${t.rubric.levels[l].label}`} title={t.rubric.levels[l].label} onClick={() => setLevel(level === l ? null : l)}
                        className={`hex figure grid h-13 place-items-center text-lg transition ${level !== null && l <= level ? (level >= 3 ? 'bg-gold-400 text-ink-950' : 'bg-warning-700 text-white') : 'bg-ink-200 text-ink-700 hover:bg-ink-300'} focus-visible:!bg-ink-950 focus-visible:!text-gold-300`}>{l}</button>
                    ))}
                  </div>
                </div>
                {level !== null && <div className="mt-2 max-w-2xl"><Comment label={`${D.comment}: ${name}`} maxLength={1000} value={comment} onChange={(next) => setLevels((p) => ({ ...p, [c.id]: { ...p[c.id], comment: next } }))} /></div>}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-ink-200 px-5 py-4 text-sm text-ink-600 sm:px-6">{t.rubric.verifiedRule}</p>
      </Step>

      <Step id="step4" n={pendingVath.length > 0 ? 4 : 3} title={D.step4}>
        <div className="space-y-5 px-5 pb-6 pt-3 sm:px-6">
          <div>
            <label htmlFor="summary" className="label">{D.summary}</label>
            <textarea id="summary" className="textarea" rows={3} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          <fieldset>
            <legend className="label">{D.finishedQuestion}</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {([[false, D.keepsGoing, D.keepsGoingText], [true, D.issueCredential, canIssue ? D.issueHelp : D.issueMissing]] as const).map(([value, title, text]) => {
                const on = (issue && canIssue) === value;
                return (
                  <label key={String(value)} className={`flex cursor-pointer items-start gap-3 rounded-[6px] border p-4 transition ${on ? 'border-ink-950 bg-gold-50 ring-1 ring-ink-950' : 'border-ink-200 hover:border-ink-400'} ${value && !canIssue ? 'cursor-not-allowed bg-ink-50' : ''}`}>
                    <input type="radio" name="termino" checked={on} disabled={value && !canIssue} onChange={() => setIssue(value)} className="mt-1 size-4 accent-ink-950" />
                    <span><span className="block font-bold leading-snug">{title}</span><span className="mt-0.5 block text-sm text-ink-600">{text}</span></span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      </Step>

      <FormFeedback state={state} t={t} />
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center justify-between gap-4 border-t border-ink-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-[8px] sm:border sm:px-6 lg:bottom-0">
        <p className="min-w-0 text-sm leading-snug text-ink-700">{pendingVath.length > 0 && <><strong className="text-ink-950">{formatHours(locale, totalVerified)} h</strong>&nbsp;· </>}{fmt(D.assessedCount, { n: assessedCount, total: data.competencies.length })}</p>
        <SubmitButton className="btn-primary shrink-0" pendingLabel={t.common.saving}>{issue && canIssue ? D.completeIssue : D.complete}</SubmitButton>
      </div>
    </form>
  );
}
