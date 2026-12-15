import { getMessages } from '@/lib/i18n/server';

/** Skeleton shown while an app page loads; its shape follows the dashboards (stat row, then main column and side). */
export default async function Loading() {
  const { t } = await getMessages();
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse space-y-6">
      <span className="sr-only">{t.common.loading}</span>
      <div className="space-y-2">
        <div className="h-8 w-64 max-w-full rounded-lg bg-ink-200" />
        <div className="h-4 w-96 max-w-full rounded-md bg-ink-100" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 rounded-2xl bg-ink-100" />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-72 rounded-2xl bg-ink-100 lg:col-span-2" />
        <div className="h-72 rounded-2xl bg-ink-100" />
      </div>
    </div>
  );
}
