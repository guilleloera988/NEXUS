'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Compass, X } from 'lucide-react';
import { ROLE_GUIDE_COOKIE } from '@/lib/help';

/**
 * "Getting started" on the dashboards of companies, supervisors and universities (improvement B7): the first steps
 * of the role's guide and a link to the whole guide. Hiding it sets a cookie, so the dashboard stops rendering it.
 */
export function RoleGuideCard({ title, steps, guideHref, openLabel, hideLabel }: {
  title: string; steps: { title: string; href: string }[]; guideHref: string; openLabel: string; hideLabel: string;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const hide = () => {
    document.cookie = `${ROLE_GUIDE_COOKIE}=hidden; path=/; max-age=31536000; samesite=lax`;
    setHidden(true);
  };
  return (
    <section className="card mb-6 p-5" aria-labelledby="role-guide-title">
      <div className="flex items-start justify-between gap-3">
        <h2 id="role-guide-title" className="flex items-center gap-2 text-base font-bold"><Compass className="size-5 text-gold-600" aria-hidden />{title}</h2>
        <button type="button" onClick={hide} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-500 hover:bg-ink-100 hover:text-ink-900">
          <X className="size-3.5" aria-hidden />{hideLabel}
        </button>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title}>
            <Link href={step.href} className="flex h-full items-start gap-2.5 rounded-xl border border-ink-200 p-3 transition hover:border-gold-300 hover:bg-gold-50/50">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink-950 text-[11px] font-bold text-gold-300" aria-hidden>{i + 1}</span>
              <span className="text-sm font-semibold text-ink-900">{step.title}</span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href={guideHref} className="link mt-3 inline-flex items-center gap-1 text-sm">{openLabel} <ArrowRight className="size-3.5" aria-hidden /></Link>
    </section>
  );
}
