'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Check, CircleHelp, Minus, X } from 'lucide-react';
import { finishChallenge, saveOutcome } from '@/actions/challenges';
import { formatDate } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import type { ChallengeOutcome, OutcomeAnswer, OutcomeScale } from '@/lib/types';
import { ActionForm, Checkbox, Choice, Field, SubmitButton } from './ui/form';
import { Dialog } from './ui/interactive';
import { Alert, Avatar, Card } from './ui/primitives';

/** Three taps and, for whoever wants, a sentence. The rest of the questions wait for the first answer. */
function OutcomeFields({ answer, quoteAllowed, wide = false }: { answer?: ChallengeOutcome['answer']; quoteAllowed: boolean; wide?: boolean }) {
  const { t } = useI18n();
  const O = t.outcome;
  const [useful, setUseful] = useState<OutcomeAnswer['useful'] | null>(answer?.useful ?? null);
  const [hire, setHire] = useState<OutcomeScale | null>(answer?.would_hire ?? null);
  const [repeat, setRepeat] = useState<OutcomeScale | null>(answer?.would_repeat ?? null);
  const scale = (['yes', 'maybe', 'no'] as const).map((value) => ({ value, label: O.scale[value] }));
  return (
    <div className="space-y-5">
      <Choice name="useful" legend={O.useful} value={useful} onChange={setUseful} options={(['yes', 'partly', 'no'] as const).map((value) => ({ value, label: O.usefulOptions[value] }))} />
      {useful && (
        <div className="subir space-y-5">
          <div className={`grid gap-5 ${wide ? 'sm:grid-cols-2' : ''}`}>
            <Choice name="would_hire" legend={O.hire} value={hire} onChange={setHire} options={scale} />
            <Choice name="would_repeat" legend={O.repeat} value={repeat} onChange={setRepeat} options={scale} />
          </div>
          <Field as="textarea" name="change_note" label={useful === 'yes' ? O.changed : O.lacking} placeholder={useful === 'yes' ? O.changedPlaceholder : O.lackingPlaceholder}
            defaultValue={answer?.change_note} maxLength={400} rows={2} />
          {/* «With my name»: nobody gives that permission for somebody else. */}
          {useful !== 'no' && (quoteAllowed ? <Checkbox name="quotable" label={O.quotable} defaultChecked={answer?.mine && answer.quotable} /> : <p className="help">{O.confidential}</p>)}
        </div>
      )}
      <p className="text-sm text-ink-600">{O.who}</p>
    </div>
  );
}

/**
 * Finishing cannot be undone, and whoever has no credential by then never gets it: the dialog says who, and asks the
 * company how it went while it still remembers. `outcome` is null where the database does not keep outcomes.
 */
export function FinishChallenge({ challengeId, outcome, startOpen = false, className }: { challengeId: string; outcome: ChallengeOutcome | null; startOpen?: boolean; className: string }) {
  const { t, locale } = useI18n();
  const O = t.outcome;
  const [open, setOpen] = useState(startOpen);
  const pending = outcome?.pending_validations ?? 0;
  const missing = outcome?.without_credential ?? [];
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(missing);
  const notices: Record<string, string> = { finished: O.finished, finishedTold: O.finishedTold, notSaved: O.notSaved };
  return (
    <Dialog open={open} onOpenChange={setOpen} title={O.finish} trigger={O.finish} triggerClassName={className} wide>
      {pending > 0 ? (
        <div className="space-y-4">
          <Alert tone="warning" title={plural(O.pendingTitle, pending)}>{O.pendingText}</Alert>
          <Link href="/validations" className="btn-primary w-full">{O.pendingAction} <ArrowRight className="size-4" aria-hidden /></Link>
        </div>
      ) : (
        <ActionForm action={finishChallenge} notice={(s) => notices[s.message ?? ''] ?? O.finished} onSuccess={() => setOpen(false)} className="space-y-5">
          <input type="hidden" name="challenge_id" value={challengeId} />
          <p className="text-ink-700">{O.finishText}</p>
          {missing.length > 0 && (
            <>
              <Alert tone="warning" title={fmt(missing.length === 1 ? O.missingTitle.one : O.missingTitle.other, { names })}>{O.missingText}</Alert>
              <Link href={`/workspace/${challengeId}`} className="btn-primary w-full">{O.missingAction} <ArrowRight className="size-4" aria-hidden /></Link>
            </>
          )}
          {outcome?.company && outcome.team > 0 && (
            <section aria-labelledby="como-te-fue" className="border-t border-ink-200 pt-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 id="como-te-fue" className="text-lg font-bold">{O.title}</h3>
                <p className="text-sm text-ink-500">{O.optional}</p>
              </div>
              <OutcomeFields wide quoteAllowed={outcome.quote_allowed} />
            </section>
          )}
          <SubmitButton className={`w-full ${missing.length > 0 ? 'btn-danger' : 'btn-primary'}`} pendingLabel={t.common.saving}>{missing.length > 0 ? O.finishAnyway : O.finish}</SubmitButton>
        </ActionForm>
      )}
    </Dialog>
  );
}

const MARKS = { yes: [Check, 'text-success-600'], partly: [Minus, 'text-gold-600'], maybe: [CircleHelp, 'text-gold-600'], no: [X, 'text-ink-500'] } as const;

/** What the company said once its challenge finished: to say it if it has not, to read it and to correct it. */
export function OutcomeCard({ challengeId, outcome, team, canCreate }: { challengeId: string; outcome: ChallengeOutcome; team: { id: string; name: string }[]; canCreate: boolean }) {
  const { t, locale } = useI18n();
  const O = t.outcome;
  const [editing, setEditing] = useState(false);
  const a = outcome.answer;
  if (!a || editing) {
    return (
      <Card id="resultado" title={O.title} className="scroll-mt-20" action={a ? <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(false)}>{t.common.cancel}</button> : undefined}>
        <ActionForm action={saveOutcome} notice={O.saved} onSuccess={() => setEditing(false)} className="space-y-5">
          <input type="hidden" name="challenge_id" value={challengeId} />
          <OutcomeFields answer={a} quoteAllowed={outcome.quote_allowed} />
          <SubmitButton className="btn-primary w-full" pendingLabel={t.common.saving}>{O.send}</SubmitButton>
        </ActionForm>
      </Card>
    );
  }
  const said = [
    { mark: a.useful, text: O.said.useful[a.useful] },
    ...(a.would_hire ? [{ mark: a.would_hire, text: O.said.hire[a.would_hire] }] : []),
    ...(a.would_repeat ? [{ mark: a.would_repeat, text: O.said.repeat[a.would_repeat] }] : []),
  ];
  return (
    <Card id="resultado" title={O.title} className="scroll-mt-20">
      <ul className="space-y-2.5">
        {said.map(({ mark, text }) => {
          const [Icon, color] = MARKS[mark];
          return <li key={text} className="flex items-start gap-2.5 leading-snug"><Icon className={`mt-0.5 size-5 shrink-0 ${color}`} aria-hidden /> <span>{text}</span></li>;
        })}
      </ul>
      {a.change_note && (
        <figure className="mt-4 border-l-2 border-gold-400 pl-3.5">
          <blockquote className="text-ink-800">«{a.change_note}»</blockquote>
          <figcaption className="mt-1 text-sm text-ink-500">{a.quotable ? O.mayQuote : O.mayNotQuote}</figcaption>
        </figure>
      )}
      <p className="mt-4 text-sm text-ink-500">{fmt(O.answeredBy, { name: a.answered_by ?? '—', date: formatDate(locale, a.updated_at) })} <button type="button" className="link" onClick={() => setEditing(true)}>{O.change}</button></p>
      {a.would_hire && a.would_hire !== 'no' && team.length > 0 && (
        <div className="mt-5 border-t border-ink-200 pt-4">
          <p className="text-sm font-semibold">{O.team}</p>
          <p className="mt-0.5 text-sm text-ink-600">{O.teamHelp}</p>
          <ul className="mt-2.5 space-y-2.5">
            {team.map((p) => <li key={p.id}><Link href={`/talent/${p.id}`} className="flex items-center gap-3 font-semibold hover:underline"><Avatar name={p.name} size="sm" /> {p.name}</Link></li>)}
          </ul>
        </div>
      )}
      {canCreate && a.would_repeat && a.would_repeat !== 'no' && <Link href="/challenges/new" className="btn-primary mt-5 w-full">{O.another} <ArrowRight className="size-4" aria-hidden /></Link>}
    </Card>
  );
}
