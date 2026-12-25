import { getMessages } from '@/lib/i18n/server';

/** Shown while a page loads, with the shape most of them have: a title, what comes next and the rest. */
export default async function Loading() {
  const { t } = await getMessages();
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">{t.common.loading}</span>
      <div className="mb-7 h-10 w-72 max-w-full rounded-[4px] bg-ink-200" />
      <div className="h-44 rounded-[var(--radius-card)] bg-ink-200" />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="h-56 rounded-[var(--radius-card)] bg-ink-100" />
        <div className="h-56 rounded-[var(--radius-card)] bg-ink-100" />
      </div>
    </div>
  );
}
