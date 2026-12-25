'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { REFUSED } from './form';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const stepOf = (control: Element) => {
  const at = control.closest<HTMLElement>('[data-step]')?.dataset.step;
  return at === undefined ? null : Number(at);
};

/**
 * A long form in steps: one is in sight and all of them are sent together. Each step is an element with `data-step`,
 * hidden while it is not its turn; `top` goes at the start of the form. What the browser or the server refuses in a step
 * that is out of sight brings that step back first: nobody can be told about a field they cannot see.
 */
export function useSteps(startAt = 0) {
  const [step, setStep] = useState(startAt);
  const top = useRef<HTMLDivElement>(null);
  const pointing = useRef(false);
  const go = (to: number) => {
    setStep(to);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  };
  /** Leaves a step only when what it asks is right; the browser points at what is not. */
  const next = () => {
    const controls = top.current?.closest('form')?.querySelectorAll<Control>(`[data-step="${step}"] :is(input, textarea, select)`) ?? [];
    for (const control of controls) if (!control.checkValidity()) { control.reportValidity(); return; }
    go(step + 1);
  };
  const onInvalidCapture = (event: FormEvent<HTMLFormElement>) => {
    const control = event.target as Control;
    const at = stepOf(control);
    if (pointing.current) { event.preventDefault(); return; }
    if (at === null || at === step) return;
    event.preventDefault();
    pointing.current = true;
    setStep(at);
    setTimeout(() => { pointing.current = false; control.reportValidity(); }, 60);
  };
  useEffect(() => {
    const form = top.current?.closest('form');
    const refused = (event: Event) => {
      const control = event.target as Control;
      const at = stepOf(control);
      if (at === null || !(event as CustomEvent<string>).detail) return;
      setStep(at);
      setTimeout(() => { control.focus({ preventScroll: true }); control.scrollIntoView({ block: 'center' }); }, 60);
    };
    form?.addEventListener(REFUSED, refused);
    return () => form?.removeEventListener(REFUSED, refused);
  }, []);
  return { step, setStep, go, next, top, onInvalidCapture };
}
