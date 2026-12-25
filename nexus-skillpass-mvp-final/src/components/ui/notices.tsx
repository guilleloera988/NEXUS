'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, TriangleAlert, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n/client';

/*
 * Short confirmations ("Evidencia guardada…"), and refusals of buttons with no room to explain them. They live in the
 * root layout, so they outlast the dialog, the panel or the page that caused them: a form that disappears as soon as
 * the server accepts it cannot tell anybody it worked.
 */
type Tone = 'done' | 'problem';
type Notice = { id: number; text: string; tone: Tone };
const VISIBLE_MS: Record<Tone, number> = { done: 9_000, problem: 15_000 };
let current: Notice | null = null;
let lastId = 0;
const listeners = new Set<() => void>();
const show = (notice: Notice | null) => {
  current = notice;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = () => current;
const none = () => null;

/** Shows a notice above the page, whatever happens to the component that asks for it. */
export function announce(text: string, tone: Tone = 'done') {
  lastId += 1;
  show({ id: lastId, text, tone });
}

export function NoticeArea() {
  const { t } = useI18n();
  const notice = useSyncExternalStore(subscribe, read, none);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!notice || held) return undefined;
    const timer = setTimeout(() => show(null), VISIBLE_MS[notice.tone]);
    return () => clearTimeout(timer);
  }, [notice, held]);
  const close = () => { setHeld(false); show(null); };
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-6">
      {/* The region is always there: screen readers announce what appears inside it. */}
      <div role="status" aria-live="polite" data-testid="notice">
        {notice && (
          <div key={notice.id} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
            className="subir pointer-events-auto flex max-w-lg items-start gap-3 rounded-[6px] border-l-4 border-gold-400 bg-ink-950 py-3 pl-4 pr-2 text-[15px] font-semibold text-white shadow-2xl">
            {notice.tone === 'done' ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-gold-400" aria-hidden /> : <TriangleAlert className="mt-0.5 size-5 shrink-0 text-gold-300" aria-hidden />}
            <p className="min-w-0 py-0.5">{notice.text}</p>
            <button type="button" onClick={close} aria-label={t.common.close} className="shrink-0 rounded-[4px] p-1.5 text-ink-300 transition hover:bg-white/10 hover:text-white"><X className="size-4" aria-hidden /></button>
          </div>
        )}
      </div>
    </div>
  );
}
