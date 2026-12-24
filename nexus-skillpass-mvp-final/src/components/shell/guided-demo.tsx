'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Compass, Loader2, X } from 'lucide-react';
import { switchPersona } from '@/actions/demo';
import { errorText, useFormAction } from '@/components/ui/form';
import { DEMO_PERSONAS, type DemoPersona } from '@/lib/demo-personas';
import { GUIDE_OPEN_KEY, GUIDE_SLOT, GUIDE_STEPS, GUIDE_STEP_KEY } from '@/lib/guide';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';

const read = (key: string) => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};
const store = (key: string, value: string) => {
  try { window.localStorage.setItem(key, value); } catch { /* private mode */ }
};

const never = () => () => undefined;
const findSlot = () => document.getElementById(GUIDE_SLOT);
const noSlot = () => null;

/**
 * The walkthrough for whoever evaluates the demo: a band that stays under the header, so it never covers the button it
 * asks to press. It keeps its place when the person changes. `className` says how far from the top it stays.
 */
export function GuidedDemo({ persona, className = 'top-15 lg:top-0' }: { persona: DemoPersona | null; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const total = GUIDE_STEPS.length;
  const start = search.get('guide') === '1';
  // Rendered client-only (see guided-demo-loader), so localStorage is available during the first render.
  const [step, setStep] = useState(() => {
    if (start) return 0;
    const saved = Number(read(GUIDE_STEP_KEY));
    return Number.isFinite(saved) ? Math.min(Math.max(saved, 0), total - 1) : 0;
  });
  const [open, setOpen] = useState(() => start || read(GUIDE_OPEN_KEY) === '1');
  const [switching, setSwitching] = useState<DemoPersona | null>(null);
  const [change, changeForm] = useFormAction(switchPersona, undefined, (state) => errorText(t, state));
  const [seen, setSeen] = useState({ start, persona, change });
  if (seen.start !== start || seen.persona !== persona || seen.change !== change) {
    // Adjust state while rendering when the guide is restarted or a persona switch has landed (or failed).
    setSeen({ start, persona, change });
    if (start && !seen.start) { setStep(0); setOpen(true); }
    if (persona !== seen.persona || change !== seen.change) setSwitching(null);
  }
  const formRef = useRef<HTMLFormElement>(null);
  const steps = t.demo.guided.steps;
  // The demo bar may reach the page together with the guide: read again once both are in place, before anything is painted.
  const slot = useSyncExternalStore(never, findSlot, noSlot);

  useEffect(() => {
    if (!start) return;
    store(GUIDE_STEP_KEY, '0');
    store(GUIDE_OPEN_KEY, '1');
    const params = new URLSearchParams(search.toString());
    params.delete('guide');
    router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
  }, [start, search, pathname, router]);

  function go(index: number) {
    const target = GUIDE_STEPS[index];
    setStep(index);
    store(GUIDE_STEP_KEY, String(index));
    if (target.persona !== persona) {
      setSwitching(target.persona);
      const form = formRef.current;
      if (form) {
        (form.elements.namedItem('persona') as HTMLInputElement).value = target.persona;
        (form.elements.namedItem('next') as HTMLInputElement).value = target.href;
        form.requestSubmit();
      }
      return;
    }
    router.push(target.href);
  }

  function toggle(value: boolean) {
    setOpen(value);
    store(GUIDE_OPEN_KEY, value ? '1' : '0');
  }

  const current = steps[step];
  const here = GUIDE_STEPS[step].href.split('?')[0] === pathname;

  const reopen = <button type="button" onClick={() => toggle(true)} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-2 font-bold hover:underline"><Compass className="size-4" aria-hidden /> {t.demo.guided.open}&nbsp;· {step + 1}/{total}</button>;
  return (
    <>
      <form ref={formRef} {...changeForm} className="hidden">
        <input type="hidden" name="persona" defaultValue="student" />
        <input type="hidden" name="next" defaultValue="/dashboard" />
      </form>
      {!open ? slot && createPortal(reopen, slot) : (
        <section aria-label={t.demo.guided.title} className={`negra no-print sticky z-20 bg-ink-950 text-white ${className}`}>
          <div className="mx-auto flex max-w-[80rem] items-center gap-3 px-4 py-3 sm:px-8 lg:gap-5">
            <span aria-hidden className="hex figure hidden h-12 shrink-0 place-items-center bg-gold-400 text-lg text-ink-950 sm:grid">{step + 1}</span>
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="text-[13px] text-ink-300">{fmt(t.demo.guided.step, { n: step + 1, total })}</p>
              <h2 className="text-[17px] font-bold leading-snug text-white">{current.title}</h2>
              <p className="hidden text-[15px] leading-snug text-ink-200 lg:block">{current.text}</p>
              {switching ? (
                <p className="mt-0.5 flex items-center gap-2 text-[15px] text-gold-300"><Loader2 className="size-4 animate-spin" aria-hidden /> {fmt(t.demo.guided.switching, { name: DEMO_PERSONAS[switching].name })}</p>
              ) : (
                <p className="mt-0.5 text-sm leading-snug text-gold-300 lg:text-[15px]"><span className="font-bold">{t.demo.guided.doThis}</span> {current.action}{' '}
                  {!here && <button type="button" onClick={() => go(step)} className="min-h-8 font-bold underline underline-offset-4">{t.demo.guided.goThere}</button>}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" className="hidden size-11 place-items-center rounded-[4px] text-ink-300 hover:bg-white/10 hover:text-white disabled:opacity-40 sm:grid" onClick={() => go(step - 1)} disabled={step === 0 || !!switching} aria-label={t.common.previous}><ArrowLeft className="size-5" aria-hidden /></button>
              {step < total - 1
                ? <button type="button" className="btn-primary max-sm:size-11 max-sm:p-0" onClick={() => go(step + 1)} disabled={!!switching}><span className="max-sm:sr-only">{t.demo.guided.next}</span> <ArrowRight className="size-5" aria-hidden /></button>
                : <button type="button" className="btn-primary" onClick={() => toggle(false)}>{t.demo.guided.finish}</button>}
              <button type="button" onClick={() => toggle(false)} className="grid size-11 place-items-center rounded-[4px] text-ink-300 hover:bg-white/10 hover:text-white" aria-label={t.demo.guided.close}><X className="size-5" aria-hidden /></button>
            </div>
          </div>
          {/* How far along the tour one is: a line that ends in a circuit node. */}
          <div className="h-0.5 bg-ink-700" aria-hidden><div className="relative h-full bg-gold-400 transition-[width] duration-500" style={{ width: `${((step + 1) / total) * 100}%` }}><span className="absolute -right-1 top-1/2 size-2.5 -translate-y-1/2 rounded-full border-2 border-gold-400 bg-ink-950" /></div></div>
        </section>
      )}
    </>
  );
}
