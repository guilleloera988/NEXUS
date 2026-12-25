import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { firstName } from '@/lib/format';
import { fmt, type Messages } from '@/lib/i18n';

/** Next to somebody's work, the way to talk to them. Whoever opens it is told there what they need to ask. */
export function InterviewBand({ name, code, demo, t, aside, className = '' }: { name: string; code: string; demo?: string | null; t: Messages; aside?: ReactNode; className?: string }) {
  const B = t.interview.band;
  const first = firstName(name);
  return (
    <section aria-labelledby="entrevista" className={`no-print flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 ${className}`}>
      <div className="min-w-0">
        <h2 id="entrevista" className="text-xl font-bold sm:text-2xl">{fmt(B.title, { name: first })}</h2>
        <p className="mt-1.5 max-w-xl text-ink-700">{fmt(B.text, { name: first })}</p>
        {aside}
      </div>
      <Link href={`/entrevista/${code}${demo ? `?demo=${demo}` : ''}`} className="btn-primary btn-lg shrink-0">{fmt(t.interview.ask, { name: first })} <ArrowRight className="size-5" aria-hidden /></Link>
    </section>
  );
}
