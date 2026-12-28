'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ROLE_GUIDE_COOKIE } from '@/lib/help';

/**
 * "Getting started" on the dashboards of companies, supervisors and universities (improvement B7): the first steps
 * of the role's guide, with a check on those already taken, and a link to the whole guide. Hiding it sets a cookie,
 * so the dashboard stops rendering it.
 */
export function RoleGuideCard({ title, steps, guideHref, openLabel, hideLabel, doneLabel }: {
  title: string; steps: { title: string; href: string; done: boolean }[]; guideHref: string; openLabel: string; hideLabel: string; doneLabel: string;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const current = steps.findIndex((step) => !step.done);
  const hide = () => {
    document.cookie = `${ROLE_GUIDE_COOKIE}=hidden; path=/; max-age=31536000; samesite=lax`;
    setHidden(true);
  };
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="role-guide-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="role-guide-title" className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={hide} className="btn-ghost btn-sm -mr-2">{hideLabel}</button>
      </div>
      <ol className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title}>
            <Link href={step.href} className="group flex h-full items-center gap-3 py-2">
              <span className={`hex figure grid h-9 shrink-0 place-items-center text-sm transition ${step.done ? 'bg-ink-950 text-gold-400' : i === current ? 'bg-gold-400' : 'bg-ink-200 group-hover:bg-gold-400'}`} aria-hidden>
                {step.done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={`font-semibold leading-snug group-hover:underline ${step.done ? 'text-ink-500' : 'text-ink-900'}`}>{step.title}{step.done && <span className="sr-only"> ({doneLabel})</span>}</span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href={guideHref} className="link mt-3 inline-block text-sm">{openLabel}</Link>
    </section>
  );
}
