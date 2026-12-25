import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import type { Messages } from '@/lib/i18n';

/**
 * Search first; the other filters, folded until somebody wants them (or while one is on). A plain GET form, so it works
 * without JavaScript and every search has its own address.
 */
export function SearchFilters({ t, q, placeholder, hidden = {}, active = 0, clearHref, children }: {
  t: Messages; q: string; placeholder: string; hidden?: Record<string, string>;
  /** How many of the folded filters are on. */
  active?: number;
  clearHref: string; children?: ReactNode;
}) {
  return (
    <form method="get" role="search" className="mb-6">
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="flex max-w-xl gap-2">
        <label htmlFor="f-q" className="sr-only">{placeholder}</label>
        <input id="f-q" name="q" type="search" defaultValue={q} placeholder={placeholder} className="input" />
        <button type="submit" className="btn-dark shrink-0"><Search className="size-4" aria-hidden /> <span className="max-sm:sr-only">{t.common.search}</span></button>
      </div>
      <div className="mt-1 flex flex-wrap items-start gap-x-5">
        {children && (
          <details className="group min-w-0 open:w-full" open={active > 0}>
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-sm font-bold text-ink-700 hover:text-ink-950 [&::-webkit-details-marker]:hidden">
              <SlidersHorizontal className="size-4" aria-hidden /> {t.common.filters}{active > 0 ? ` (${active})` : ''} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
            </summary>
            <div className="card grid items-end gap-3 p-4 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
              {children}
              <button type="submit" className="btn-dark">{t.common.apply}</button>
            </div>
          </details>
        )}
        {(q || active > 0) && <Link href={clearHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-600 underline decoration-ink-300 underline-offset-4 hover:text-ink-950">{t.common.clear}</Link>}
      </div>
    </form>
  );
}

export function FilterSelect({ id, name, label, value, any, options }: { id: string; name: string; label: string; value: string; any: string; options: { value: string; label: string }[] }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} name={name} defaultValue={value} className="select">
        <option value="">{any}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
