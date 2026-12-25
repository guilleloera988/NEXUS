'use client';

import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation';
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type SubmitEvent } from 'react';
import { useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { IDLE, type ActionState } from '@/lib/action-state';
import { sendClientError } from '@/lib/client-error';
import { fmt, type Messages } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { announce } from './notices';

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
/** A confirmation shown above the page (notices.tsx): for forms that go away once the server accepts them. */
type Notice = string | ((state: ActionState) => string | undefined);

/**
 * Runs a Server Action from the browser. A request that got no proper answer (no connection, a new version of
 * SkillPass, a body over the limit) becomes a message like any other instead of replacing the page by an error page.
 */
export async function runFromBrowser(call: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await call();
  } catch (error) {
    unstable_rethrow(error); // redirect() and notFound() belong to Next
    const at = Date.now();
    if (unstable_isUnrecognizedActionError(error)) return { ok: false, error: 'new_version', at };
    // What fetch() throws when there is no answer at all.
    if (error instanceof TypeError || navigator.onLine === false) return { ok: false, error: 'no_connection', at };
    if (/too large|body exceeded/i.test(error instanceof Error ? error.message : '')) return { ok: false, error: 'file_too_large', at };
    sendClientError(error, 'error');
    return { ok: false, error: 'unexpected', at };
  }
}

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isControl = (el: Element): el is Control =>
  (el instanceof HTMLInputElement && el.type !== 'hidden') || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

/** Sent to the control whose value the server refused, with the reason; FieldBox writes it there. An empty one takes it back. */
export const REFUSED = 'skillpass:refused';
const refuse = (control: Element, reason: string) => !control.dispatchEvent(new CustomEvent(REFUSED, { bubbles: true, cancelable: true, detail: reason }));

/** Takes the person to the field the server refused, and names it in the message as it reads on screen. */
function showAtField(form: HTMLFormElement, state: ActionState, t: Messages): ActionState {
  const { field } = state;
  if (!field) return state;
  // Editors that post one JSON value say which field each control is in data-field.
  const controls = [...form.elements].filter(isControl);
  const find = (name: string) => controls.find((el) => el.name === name || el.dataset.field === name);
  const control = find(field) ?? find(field.split('.')[0]);
  if (!control) return state;
  // Several boxes with one name are one question: the legend asks it. A label starts with its words; the "*" or a note follow.
  const group = controls.filter((el) => el.name && el.name === control.name).length > 1 && control.closest('fieldset')?.querySelector('legend');
  const caption = group || control.labels?.[0];
  const named = { ...state, label: (caption?.firstChild?.textContent || caption?.textContent)?.trim() || undefined };
  const shown = refuse(control, errorText(t, named));
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: 'center' });
  return { ...named, shown };
}

/**
 * State and <form> props of a form bound to a Server Action; use it instead of useActionState.
 *
 * React resets an uncontrolled form after every <form action={…}> run, also when the server refused it: people lost
 * what they had written, and a saved <select> went back to its old option. So the form is sent from onSubmit and stays
 * as it was; `action` remains for browsers without JavaScript (and a click before the page is ready).
 *
 * `notice` confirms above the page; `problem` words a refusal there too, for forms that show no feedback of their own.
 */
export function useFormAction(action: Action, notice?: Notice, problem?: (state: ActionState) => string) {
  const { t } = useI18n();
  const [posted, formAction] = useActionState(action, IDLE);
  const [sent, send] = useActionState(async (prev: ActionState, { form, data }: { form: HTMLFormElement; data: FormData }) => {
    const answer = await runFromBrowser(() => action(prev, data));
    const result = answer.ok ? answer : showAtField(form, answer, t);
    const text = result.ok ? (typeof notice === 'function' ? notice(result) : notice) : problem?.(result);
    if (text) announce(text, result.ok ? 'done' : 'problem');
    return result;
  }, IDLE);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    form.querySelectorAll('[aria-invalid="true"]').forEach((control) => refuse(control, ''));
    const data = new FormData(form);
    const pressed = event.submitter; // the button's own name and value: "approve", "reject"…
    if (pressed instanceof HTMLButtonElement && pressed.name) data.append(pressed.name, pressed.value);
    // Started in this event, the transition also drives useFormStatus (SubmitButton).
    startTransition(() => send({ form, data }));
  };
  return [sent.at ? sent : posted, { action: formAction, onSubmit }] as const;
}

export function errorText(t: Messages, state: ActionState) {
  if (!state.error) return '';
  const errors = t.errors as Record<string, string>;
  // "<key>_any" words the error without its field, for when the server did not report one.
  const template = (!state.field && errors[`${state.error}_any`]) || errors[state.error] || t.errors.generic;
  const fieldKey = state.field?.split('.')[0] ?? '';
  // What a challenge lacks is said with the words of its form.
  const names: Record<string, string> = state.error === 'challenge_incomplete' ? { ...t.fields, ...t.challenges.needs } : t.fields;
  const field = state.label ?? names[fieldKey] ?? state.field ?? '';
  return fmt(template, { field, limit: (state.limit ?? 0).toLocaleString('en-US') });
}

/**
 * Form bound to a Server Action with accessible feedback. `success` is written under the form; `notice` above the page,
 * for forms that disappear when they succeed (a dialog that closes, a request that leaves the list).
 */
export function ActionForm({ action, children, className = '', success, notice, resetOnSuccess = false, onSuccess, id, onInvalidCapture }: {
  action: Action; children: ReactNode; className?: string; success?: string; notice?: Notice; resetOnSuccess?: boolean;
  onSuccess?: (state: ActionState) => void; id?: string; onInvalidCapture?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [state, form] = useFormAction(action, notice);
  const { t } = useI18n();
  const ref = useRef<HTMLFormElement>(null);
  const last = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state.at || state.at === last.current) return;
    last.current = state.at;
    if (state.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    }
  }, [state, resetOnSuccess, onSuccess]);
  return (
    <form ref={ref} {...form} className={className} id={id} onInvalidCapture={onInvalidCapture}>
      {children}
      <FormFeedback state={state} success={success} t={t} />
    </form>
  );
}

export function FormFeedback({ state, success, t }: { state: ActionState; success?: string; t: Messages }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // It goes under the button: in a long form, on a phone above all, that is below what the person is looking at.
  useEffect(() => { if (state.at) ref.current?.scrollIntoView({ block: 'nearest' }); }, [state.at]);
  // The field itself already says it.
  if (!state.at || state.shown) return <div aria-live="polite" className="sr-only" />;
  if (state.ok) {
    return success ? (
      <p ref={ref} role="status" aria-live="polite" className="mt-3 scroll-my-4 rounded-[4px] bg-success-50 px-4 py-2.5 text-[15px] font-semibold text-success-700">{success}</p>
    ) : <div aria-live="polite" className="sr-only">{t.common.done}</div>;
  }
  return <p ref={ref} role="alert" className="mt-3 scroll-my-4 rounded-[4px] bg-danger-50 px-4 py-2.5 text-[15px] font-semibold text-danger-700">{errorText(t, state)}</p>;
}

export function SubmitButton({ children, className = 'btn-primary', pendingLabel, name, value, disabled, form, describedBy }: {
  children: ReactNode; className?: string; pendingLabel?: string; name?: string; value?: string; disabled?: boolean; form?: string; describedBy?: string;
}) {
  const { pending, data } = useFormStatus();
  const mine = !name || !data || data.get(name) === value;
  const busy = pending && mine;
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={busy} name={name} value={value} form={form} aria-describedby={describedBy}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {busy && pendingLabel ? pendingLabel : children}
    </button>
  );
}

type ControlProps = { id: string; required?: boolean; 'aria-invalid'?: true; 'aria-describedby'?: string };

/** Label, help and error of one control. `children` puts on the control what ties it to them. */
export function FieldBox({ label, note, required, help, className, children }: {
  label: string; note?: ReactNode; required?: boolean; help?: string; className?: string; children: (control: ControlProps) => ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [reason, setReason] = useState(''); // why the server refused it, until the person changes it or sends the form again
  useEffect(() => {
    const el = box.current;
    const hear = (event: Event) => { event.preventDefault(); setReason((event as CustomEvent<string>).detail); };
    el?.addEventListener(REFUSED, hear);
    return () => el?.removeEventListener(REFUSED, hear);
  }, []);
  const describedBy = [reason && `${id}-error`, help && `${id}-help`].filter(Boolean).join(' ');
  return (
    <div ref={box} className={className} onInput={() => setReason('')}>
      <label htmlFor={id} className="label">
        {label}{required ? <span className="text-danger-600" aria-hidden> *</span> : note}
      </label>
      {children({ id, required, 'aria-invalid': reason ? true : undefined, 'aria-describedby': describedBy || undefined })}
      {reason && <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-danger-700">{reason}</p>}
      {help && <p id={`${id}-help`} className="help">{help}</p>}
    </div>
  );
}

type FieldProps = {
  label: string; name: string; help?: string; required?: boolean; className?: string;
} & ({ as?: 'input'; type?: string; defaultValue?: string | number | null; placeholder?: string; min?: number | string; max?: number | string; step?: number | string; autoComplete?: string; minLength?: number; maxLength?: number; inputMode?: 'numeric' | 'decimal' | 'email' | 'url' | 'text'; pattern?: string }
  | { as: 'textarea'; defaultValue?: string | null; placeholder?: string; rows?: number; minLength?: number; maxLength?: number }
  | { as: 'select'; defaultValue?: string | null; options: { value: string; label: string }[]; placeholder?: string });

export function Field(props: FieldProps) {
  const { label, name, help, required, className } = props;
  return (
    <FieldBox label={label} help={help} required={required} className={className}>
      {(control) => (props.as === 'textarea' ? (
        <textarea {...control} name={name} className="textarea" defaultValue={props.defaultValue ?? ''} placeholder={props.placeholder}
          rows={props.rows ?? 4} minLength={props.minLength} maxLength={props.maxLength} />
      ) : props.as === 'select' ? (
        <select {...control} name={name} className="select" defaultValue={props.defaultValue ?? ''}>
          {props.placeholder !== undefined && <option value="">{props.placeholder}</option>}
          {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input {...control} name={name} className="input" type={props.type ?? 'text'} defaultValue={props.defaultValue ?? ''} placeholder={props.placeholder}
          min={props.min} max={props.max} step={props.step} autoComplete={props.autoComplete} minLength={props.minLength} maxLength={props.maxLength}
          inputMode={props.inputMode} pattern={props.pattern} title={props.pattern ? help : undefined} />
      ))}
    </FieldBox>
  );
}

export function Checkbox({ name, label, help, defaultChecked, value, required }: { name: string; label: ReactNode; help?: string; defaultChecked?: boolean; value?: string; required?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" name={name} value={value} defaultChecked={defaultChecked} required={required} className="checkbox" aria-describedby={help ? `${id}-help` : undefined} />
      <div>
        <label htmlFor={id} className="text-sm font-medium text-ink-900">{label}</label>
        {help && <p id={`${id}-help`} className="help">{help}</p>}
      </div>
    </div>
  );
}

/** One question with two or three short answers: native radios that look like a switch, so arrows and screen readers work. */
export function Choice<T extends string>({ name, legend, options, value, onChange }: { name: string; legend: string; options: readonly { value: T; label: string }[]; value: T | null; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex gap-1 rounded-[4px] bg-ink-100 p-1">
        {options.map((o) => (
          <label key={o.value} className="relative flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-[3px] px-2 text-center text-[15px] font-bold leading-tight text-ink-700 transition hover:bg-ink-200 has-checked:bg-ink-950 has-checked:text-gold-400 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold-600">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Toggle-chip multi-select backed by native checkboxes (keyboard and screen-reader friendly). */
export function ChipGroup({ name, legend, options, defaultValues = [], help, max }: {
  name: string; legend: string; options: { value: string; label: string; hint?: string }[]; defaultValues?: string[]; help?: string; max?: number;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={help ? `${id}-help` : undefined}>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-2" data-max={max}>
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer" title={o.hint}>
            <input type="checkbox" name={name} value={o.value} defaultChecked={defaultValues.includes(o.value)} className="peer sr-only" />
            <span className="inline-flex min-h-9 items-center rounded-[4px] border border-ink-300 bg-white px-3 py-1 text-[13px] font-semibold text-ink-700 transition
              hover:border-ink-500 peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-gold-300 peer-focus-visible:ring-3 peer-focus-visible:ring-gold-200">
              {o.label}
            </span>
          </label>
        ))}
      </div>
      {help && <p id={`${id}-help`} className="help">{help}</p>}
    </fieldset>
  );
}
