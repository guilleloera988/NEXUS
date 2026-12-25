import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ValidationReview } from '@/components/validation-review';
import { Alert, Avatar, Card, Figures, StatusBadge } from '@/components/ui/primitives';
import { DOT, competencyName, formatDateTime, formatHours } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { getMfaState, mfaPending } from '@/lib/server/mfa';
import type { ValidationDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.validations.detail.title };
}

export default async function ValidationPage({ params, searchParams }: PageProps<'/validations/[id]'>) {
  const { id } = await params;
  const justDone = (await searchParams).done === '1';
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireMe();
  const data = await read<ValidationDetail | null>('sp_validation', { id });
  if (!data) notFound();
  const { t, locale } = await getMessages();
  const D = t.validations.detail;
  const submitted = data.vath.reduce((a, v) => a + Number(v.submitted_hours), 0);
  const decisionLabels = D.decisionLabels as Record<string, string>;
  return (
    <>
      <Link href="/validations" transitionTypes={['navegar']} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"><ArrowLeft className="size-4" aria-hidden /> {t.validations.title}</Link>
      <header className="mb-6 flex items-start gap-4 sm:gap-5">
        <Avatar name={data.student.full_name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="mb-1"><StatusBadge status={data.request.outcome ?? data.request.status} label={data.request.outcome ? t.status.outcome[data.request.outcome] : t.status.request[data.request.status]} /></p>
          <h1 className="text-[1.75rem] font-extrabold leading-tight sm:text-4xl">{data.student.full_name}</h1>
          <p className="mt-0.5 text-ink-600">{[data.student.career, data.student.university].filter(Boolean).join(DOT)}</p>
          <p className="mt-2"><Link href={`/workspace/${data.challenge.id}`} transitionTypes={['navegar']} className="link">{data.challenge.title}</Link></p>
        </div>
      </header>
      {data.request.student_note && <blockquote className="mb-6 max-w-3xl border-l-2 border-gold-400 pl-4 text-lg text-ink-800">{data.request.student_note}</blockquote>}

      <Figures className="mb-6" items={[
        // A corrected piece of evidence comes back without hours of its own.
        ...(submitted > 0 ? [{ label: D.submittedHours, value: `${formatHours(locale, submitted)} h` }] : []),
        { label: plural(t.nouns.evidence, data.evidence.length), value: data.evidence.length },
        { label: D.verifiedSoFar, value: `${formatHours(locale, data.assignment.verified_hours)} h` },
      ]} />

      {data.can_decide && mfaPending(await getMfaState()) ? (
        <Alert tone="warning" className="mb-6">
          {t.auth.mfa.validationNeeded}{' '}
          <Link href={`/mfa?next=${encodeURIComponent(`/validations/${id}`)}`} className="font-semibold underline">{t.auth.mfa.validationLink}</Link>
        </Alert>
      ) : data.can_decide ? <ValidationReview data={data} /> : (
        <div className="space-y-6">
          {justDone && data.request.status === 'completed' && (
            <Alert tone="success" title={D.completed}>
              {data.request.outcome && <p>{t.status.outcome[data.request.outcome]}</p>}
              {data.request.credential_code && (
                <p className="mt-1 font-semibold">{fmt(t.workspace.validation.credentialIssued, { code: data.request.credential_code })}</p>
              )}
            </Alert>
          )}
          {!justDone && <Alert tone={data.request.status === 'pending' ? 'warning' : 'info'}>{data.request.status === 'pending' ? (data.request.student_id === me.profile.id ? D.selfNote : D.cannotDecide) : D.readOnly}</Alert>}
          {data.request.summary_comment && <Card title={D.summaryDone}><p className="whitespace-pre-line text-ink-800">{data.request.summary_comment}</p><p className="mt-2 text-sm text-ink-600">{data.request.completed_by_name}&nbsp;· {formatDateTime(locale, data.request.completed_at)}</p></Card>}
          <Card title={D.assessment} bodyClassName="">
            <ul className="divide-y divide-ink-200">
              {data.competencies.map((c) => (
                <li key={c.id} className="flex items-center gap-4 px-5 py-3 sm:px-6">
                  <span aria-hidden className={`hex figure grid h-10 shrink-0 place-items-center ${!c.assessed_level ? 'bg-ink-200 text-ink-500' : c.assessed_level >= 3 ? 'bg-gold-400' : 'bg-warning-700 text-white'}`}>{c.assessed_level ?? '–'}</span>
                  <span className="min-w-0 flex-1 font-semibold">{competencyName(locale, c)}</span>
                  <span className="text-sm text-ink-600">{c.assessed_level ? t.rubric.levels[c.assessed_level as 1 | 2 | 3 | 4 | 5].label : t.rubric.notAssessed}</span>
                </li>
              ))}
            </ul>
          </Card>
          {data.decisions.length > 0 && (
            <Card title={D.decisions} bodyClassName="">
              <ul className="divide-y divide-ink-200">
                {data.decisions.map((d) => {
                  const item = d.item_type === 'vath' ? data.vath.find((v) => v.id === d.item_id)?.activity : d.item_type === 'evidence' ? data.evidence.find((e) => e.id === d.item_id)?.title : t.myData.values.item.assignment;
                  const hours = d.item_type === 'vath' ? fmt(D.hoursChange, { submitted: String(d.previous_value.submitted_hours ?? ''), verified: String(d.new_value.verified_hours ?? '') }) : '';
                  return (
                    <li key={d.id} className="px-5 py-3.5 sm:px-6">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1"><p className="min-w-0 font-semibold">{item}</p><StatusBadge status={d.decision === 'changes_requested' ? 'reviewed' : d.decision} label={decisionLabels[d.decision] ?? d.decision} /></div>
                      {d.comment && <p className="mt-1 text-ink-800">{d.comment}</p>}
                      <p className="mt-0.5 text-sm text-ink-600">{[hours, d.decided_by_name, formatDateTime(locale, d.decided_at)].filter(Boolean).join(DOT)}</p>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
