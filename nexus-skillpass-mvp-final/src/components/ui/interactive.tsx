'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, Copy, Printer, X, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/lib/i18n/client';

export function CopyButton({ value, label, className = 'btn-outline btn-sm' }: { value: string; label?: string; className?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button type="button" onClick={copy} className={className} aria-live="polite">
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? t.common.copied : label ?? t.common.copy}
    </button>
  );
}

/** Prints one element of the page (globals.css hides the rest on paper). */
function printOnly(id: string) {
  const root = document.documentElement;
  const path: Element[] = [];
  for (let el: Element | null = document.getElementById(id); el && el !== root; el = el.parentElement) path.push(el);
  if (path.length === 0) { window.print(); return; }
  path.forEach((el) => el.classList.add('print-path'));
  path[0].classList.add('print-target');
  root.classList.add('print-one');
  // Undone at the next touch or key, not on "afterprint": phones lay the page out again whenever the paper changes.
  const restore = () => {
    path.forEach((el) => el.classList.remove('print-path', 'print-target'));
    root.classList.remove('print-one');
    window.removeEventListener('pointerdown', restore, true);
    window.removeEventListener('keydown', restore, true);
  };
  window.addEventListener('pointerdown', restore, true);
  window.addEventListener('keydown', restore, true);
  window.print();
}

/** Opens the browser's print dialog, where a PDF can be saved. `target` is the id of the only element to print. */
export function PrintButton({ label, className = 'btn-outline btn-sm', target }: { label: string; className?: string; target?: string }) {
  return (
    <button type="button" onClick={() => (target ? printOnly(target) : window.print())} className={className}>
      <Printer className="size-4" aria-hidden /> {label}
    </button>
  );
}

/** A row that scrolls sideways on phones and keeps what is current in sight. */
export function Strip({ active, className = '', children }: { active: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const current = strip?.querySelector<HTMLElement>('[aria-current=page], [aria-pressed=true]');
    if (strip && current) strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2;
  }, [active]);
  return <div ref={ref} className={`scrollbar-none relative overflow-x-auto overscroll-x-contain ${className}`}>{children}</div>;
}

/** The strip of LinkTabs. */
export function TabStrip({ label, active, children }: { label: string; active: string; children: ReactNode }) {
  return <nav aria-label={label}><Strip active={active} className="-mx-1 mb-5">{children}</Strip></nav>;
}

const noopSubscribe = () => () => undefined;

export function ShareButton({ url, title, label, className = 'btn-outline btn-sm' }: { url: string; title: string; label: string; className?: string }) {
  const supported = useSyncExternalStore(noopSubscribe, () => typeof navigator.share === 'function', () => false);
  if (!supported) return <CopyButton value={url} label={label} className={className} />;
  return (
    <button type="button" className={className} onClick={() => navigator.share({ title, url }).catch(() => undefined)}>{label}</button>
  );
}

/** Two or three ways of doing one thing: the chosen one decides what the form asks next. */
export function Segmented<T extends string>({ legend, value, onChange, options }: {
  legend: string; value: T; onChange: (value: T) => void; options: { value: T; label: string; icon?: LucideIcon }[];
}) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex gap-1 rounded-[4px] bg-ink-100 p-1" role="radiogroup" aria-label={legend}>
        {options.map(({ value: option, label, icon: Icon }) => (
          <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
            className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-[3px] px-2 text-[13px] font-bold leading-tight transition sm:text-sm ${value === option ? 'bg-ink-950 text-gold-400' : 'text-ink-700 hover:bg-ink-200'}`}>
            {Icon && <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden />} {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function WhatsAppIcon({ className = 'size-4' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.700 6.700 0 0 1-3.300-2.900c-.3-.4.3-.4.7-1.300.1-.2 0-.3 0-.5l-.800-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.700.3 3 3 0 0 0-.900 2.200 5.200 5.200 0 0 0 1.100 2.700 11.900 11.900 0 0 0 4.500 4c1.700.7 2.300.800 3.100.6a2.700 2.700 0 0 0 1.700-1.200c.2-.6.2-1.100.1-1.200Z" /></svg>;
}

/** WhatsApp is where most people here share things: the message is written, the person chooses who gets it. */
export function WhatsAppLink({ text, label, className = 'btn-outline btn-sm' }: { text: string; label: string; className?: string }) {
  return (
    <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={className}>
      <WhatsAppIcon />
      {label}
    </a>
  );
}

/**
 * Accessible modal based on the native <dialog> element (focus trap and Escape handled by the browser). On phones it
 * rises from the bottom, where the thumb is. `triggerLabel` names the button when its content does not say enough (an icon).
 */
export function Dialog({ trigger, triggerLabel, title, children, triggerClassName = 'btn-outline', wide = false, open: controlledOpen, onOpenChange }: {
  trigger?: ReactNode; triggerLabel?: string; title: string; children: ReactNode | ((close: () => void) => ReactNode); triggerClassName?: string; wide?: boolean;
  open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  const [internal, setInternal] = useState(false);
  const open = controlledOpen ?? internal;
  const setOpen = (value: boolean) => { if (onOpenChange) onOpenChange(value); else setInternal(value); };
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const close = () => setOpen(false);
  return (
    <>
      {trigger && <button type="button" className={triggerClassName} aria-label={triggerLabel} onClick={() => setOpen(true)}>{trigger}</button>}
      {/* A dialog inherits the text style of where its button is (a header that never wraps, a right-aligned cell): start afresh. */}
      <dialog ref={ref} onClose={close} aria-label={title}
        className={`m-auto w-full whitespace-normal bg-white p-0 text-left text-base font-normal text-ink-900 shadow-2xl backdrop:bg-ink-950/60 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-t-[10px] sm:w-[calc(100%-2rem)] sm:rounded-[8px] ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}>
        {open && (
          // `relative` makes this scroller the containing block of absolutely positioned content (the
          // sr-only checkboxes of chip pickers); otherwise the <dialog> itself overflows and shows a
          // second scrollbar.
          <div className="relative max-h-[88dvh] overflow-y-auto overscroll-contain">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white py-3 pl-5 pr-3 sm:pl-6">
              <h2 className="text-xl font-bold leading-tight">{title}</h2>
              <button type="button" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-[4px] text-ink-600 hover:bg-ink-100" aria-label={t.common.close}><X className="size-5" aria-hidden /></button>
            </div>
            <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-1 sm:px-6">{typeof children === 'function' ? children(close) : children}</div>
          </div>
        )}
      </dialog>
    </>
  );
}
