'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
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

/** The strip of LinkTabs: keeps the current tab in sight when the strip is wider than the screen (phones). */
export function TabStrip({ label, active, children }: { label: string; active: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-current=page]');
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [active]);
  return <nav ref={ref} aria-label={label} className="scrollbar-none relative -mx-1 mb-5 overflow-x-auto overscroll-x-contain">{children}</nav>;
}

const noopSubscribe = () => () => undefined;

export function ShareButton({ url, title, label, className = 'btn-outline btn-sm' }: { url: string; title: string; label: string; className?: string }) {
  const supported = useSyncExternalStore(noopSubscribe, () => typeof navigator.share === 'function', () => false);
  if (!supported) return <CopyButton value={url} label={label} className={className} />;
  return (
    <button type="button" className={className} onClick={() => navigator.share({ title, url }).catch(() => undefined)}>{label}</button>
  );
}

/** Accessible modal based on the native <dialog> element (focus trap and Escape handled by the browser). */
/** `triggerLabel` names the button when its content does not say enough (an icon). */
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
        className={`m-auto w-[calc(100%-2rem)] whitespace-normal text-left text-base font-normal text-ink-900 ${wide ? 'max-w-3xl' : 'max-w-lg'} rounded-2xl border border-ink-200 bg-white p-0 shadow-2xl backdrop:bg-ink-950/50 backdrop:backdrop-blur-sm`}>
        {open && (
          // `relative` makes this scroller the containing block of absolutely positioned content (the
          // sr-only checkboxes of chip pickers); otherwise the <dialog> itself overflows and shows a
          // second scrollbar.
          <div className="relative max-h-[85vh] overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-ink-100 bg-white px-5 py-4">
              <h2 className="text-lg font-bold">{title}</h2>
              <button type="button" onClick={close} className="btn-ghost btn-sm" aria-label={t.common.close}><X className="size-4" aria-hidden /></button>
            </div>
            <div className="p-5">{typeof children === 'function' ? children(close) : children}</div>
          </div>
        )}
      </dialog>
    </>
  );
}
