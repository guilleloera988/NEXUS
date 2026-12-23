'use client';

import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation';
import { startTransition, useActionState, useEffect, useId, useRef, type ReactNode, type SubmitEvent } from 'react';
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
  const [posted, formAction] = useActionState(action, IDLE);
  const [sent, send] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await runFromBrowser(() => action(prev, fd));
    const text = result.ok ? (typeof notice === 'function' ? notice(result) : notice) : problem?.(result);
    if (text) announce(text, result.ok ? 'done' : 'problem');
    return result;
  }, IDLE);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const pressed = event.submitter; // the button's own name and value: "approve", "reject"…
    if (pressed instanceof HTMLButtonElement && pressed.name) data.append(pressed.name, pressed.value);
    // Started in this event, the transition also drives useFormStatus (SubmitButton).
    startTransition(() => send(data));
  };
  return [sent.at ? sent : posted, { action: formAction, onSubmit }] as const;
}

export function errorText(t: Messages, state: ActionState) {
  if (!state.error) return '';
  const errors = t.errors as Record<string, string>;
  // "<key>_any" words the error without its field, for when the server did not report one.
  const template = (!state.field && errors[`${state.error}_any`]) || errors[state.error] || t.errors.generic;
  const fieldKey = state.field?.split('.')[0] ?? '';
  const field = (t.fields as Record<string, string>)[fieldKey] ?? state.field ?? '';
  return fmt(template, { field });
}

/**
 * Form bound to a Server Action with accessible feedback. `success` is written under the form; `notice` above the page,
 * for forms that disappear when they succeed (a dialog that closes, a request that leaves the list).
 */
export function ActionForm({ action, children, className = '', success, notice, resetOnSuccess = false, onSuccess, id }: {
  action: Action; children: ReactNode; className?: string; success?: string; notice?: Notice; resetOnSuccess?: boolean;
  onSuccess?: (state: ActionState) => void; id?: string;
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
    <form ref={ref} {...form} className={className} id={id}>
      {children}
      <FormFeedback state={state} success={success} t={t} />
    </form>
  );
}

export function FormFeedback({ state, success, t }: { state: ActionState; success?: string; t: Messages }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // It goes under the button: in a long form, on a phone above all, that is below what the person is looking at.
  useEffect(() => { if (state.at) ref.current?.scrollIntoView({ block: 'nearest' }); }, [state.at]);
  if (!state.at) return <div aria-live="polite" className="sr-only" />;
  if (state.ok) {
    return success ? (
      <p ref={ref} role="status" aria-live="polite" className="mt-3 scroll-my-4 rounded-lg bg-success-50 px-3 py-2 text-sm font-medium text-success-700">{success}</p>
    ) : <div aria-live="polite" className="sr-only">{t.common.done}</div>;
  }
  return <p ref={ref} role="alert" className="mt-3 scroll-my-4 rounded-lg bg-danger-50 px-3 py-2 text-sm font-medium text-danger-700">{errorText(t, state)}</p>;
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

type FieldProps = {
  label: string; name: string; help?: string; required?: boolean; className?: string;
} & ({ as?: 'input'; type?: string; defaultValue?: string | number | null; placeholder?: string; min?: number | string; max?: number | string; step?: number | string; autoComplete?: string; maxLength?: number; inputMode?: 'numeric' | 'decimal' | 'email' | 'url' | 'text'; pattern?: string }
  | { as: 'textarea'; defaultValue?: string | null; placeholder?: string; rows?: number; maxLength?: number }
  | { as: 'select'; defaultValue?: string | null; options: { value: string; label: string }[]; placeholder?: string });

export function Field(props: FieldProps) {
  const id = useId();
  const helpId = props.help ? `${id}-help` : undefined;
  const { label, name, help, required, className = '' } = props;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}{required && <span className="text-danger-600" aria-hidden> *</span>}
      </label>
      {props.as === 'textarea' ? (
        <textarea id={id} name={name} className="textarea" defaultValue={props.defaultValue ?? ''} placeholder={props.placeholder}
          rows={props.rows ?? 4} maxLength={props.maxLength} required={required} aria-describedby={helpId} />
      ) : props.as === 'select' ? (
        <select id={id} name={name} className="select" defaultValue={props.defaultValue ?? ''} required={required} aria-describedby={helpId}>
          {props.placeholder !== undefined && <option value="">{props.placeholder}</option>}
          {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input id={id} name={name} className="input" type={props.type ?? 'text'} defaultValue={props.defaultValue ?? ''} placeholder={props.placeholder}
          min={props.min} max={props.max} step={props.step} autoComplete={props.autoComplete} maxLength={props.maxLength} inputMode={props.inputMode}
          pattern={props.pattern} title={props.pattern ? help : undefined} required={required} aria-describedby={helpId} />
      )}
      {help && <p id={helpId} className="help">{help}</p>}
    </div>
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
            <span className="inline-flex items-center rounded-full border border-ink-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 transition
              peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-gold-200 peer-focus-visible:ring-4 peer-focus-visible:ring-gold-200">
              {o.label}
            </span>
          </label>
        ))}
      </div>
      {help && <p id={`${id}-help`} className="help">{help}</p>}
    </fieldset>
  );
}
