'use client';

import { ArrowRight, Building2, ClipboardCheck, GraduationCap, Play, Shield, UserRound } from 'lucide-react';
import { enterDemo } from '@/actions/demo';
import { FormFeedback, SubmitButton, useFormAction } from '@/components/ui/form';
import type { DemoPersona } from '@/lib/demo-personas';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';

const ICONS: Record<DemoPersona, typeof UserRound> = { student: UserRound, company: Building2, supervisor: ClipboardCheck, university: GraduationCap, admin: Shield };

export function StartGuided() {
  const { t } = useI18n();
  const [state, form] = useFormAction(enterDemo);
  return (
    <form {...form}>
      <input type="hidden" name="persona" value="student" />
      <input type="hidden" name="next" value="/dashboard?guide=1" />
      <input type="hidden" name="fresh" value="1" />
      <SubmitButton className="btn-primary btn-lg" pendingLabel={t.demo.entering}><Play className="size-5" fill="currentColor" aria-hidden /> {t.demo.startGuided}</SubmitButton>
      <FormFeedback state={state} t={t} />
    </form>
  );
}

/** One of the demo's people: the whole card enters as them. `quiet` is for the AINDEV team, who are not whom the demo is for. */
export function PersonaCard({ persona, quiet = false }: { persona: DemoPersona; quiet?: boolean }) {
  const { t } = useI18n();
  const [state, form] = useFormAction(enterDemo);
  const info = t.demo.personas[persona];
  const Icon = ICONS[persona];
  const enter = fmt(t.demo.enter, { name: info.short });
  return (
    <form {...form} className={quiet ? 'inline' : 'card group relative flex h-full flex-col p-5 transition hover:border-gold-500 hover:shadow-[var(--shadow-lift)]'}>
      <input type="hidden" name="persona" value={persona} />
      <input type="hidden" name="next" value="/dashboard" />
      {quiet ? <SubmitButton className="link min-h-11" pendingLabel={t.demo.entering}>{enter}</SubmitButton> : (
        <>
          <span className="hex grid h-13 w-fit place-items-center bg-ink-950 text-gold-400 transition group-hover:bg-gold-400 group-hover:text-ink-950"><Icon className="size-5" aria-hidden /></span>
          <h3 className="mt-4 text-xl font-bold">{info.role}</h3>
          <p className="mt-1 flex-1 text-[15px] text-ink-700">{info.text}</p>
          <SubmitButton className="mt-5 inline-flex min-h-11 items-center justify-between gap-2 text-left font-bold after:absolute after:inset-0" pendingLabel={t.demo.entering}>{enter} <ArrowRight className="size-5 text-gold-600 transition group-hover:translate-x-1" aria-hidden /></SubmitButton>
        </>
      )}
      <FormFeedback state={state} t={t} />
    </form>
  );
}
