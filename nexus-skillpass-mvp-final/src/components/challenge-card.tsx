import Link from 'next/link';
import { ArrowRight, BadgeCheck } from 'lucide-react';
import { DOT, formatHours } from '@/lib/format';
import { fmt, plural, type Locale, type Messages } from '@/lib/i18n';
import type { ChallengeCard as Card } from '@/lib/types';
import { Badge, HexProgress, StatusBadge } from './ui/primitives';

/** One challenge in a list: who offers it, what it is and what it asks for. The whole card opens it. */
export function ChallengeCardView({ c, t, locale, student, own = false }: { c: Card; t: Messages; locale: Locale; student: boolean; own?: boolean }) {
  const C = t.challenges;
  const participating = c.my_assignment === 'active' || c.my_assignment === 'completed';
  const facts = [plural(t.counts.weeks, c.duration_weeks), `${formatHours(locale, c.estimated_vath)} h`, t.enums.modality[c.modality], c.modality === 'remote' ? '' : c.location].filter(Boolean);
  const news = student ? null : c.pending_validations > 0 ? plural(t.counts.validationsPending, c.pending_validations)
    : c.pending_applications > 0 ? plural(t.counts.candidatesToReview, c.pending_applications) : null;
  return (
    <article className="card group relative flex h-full flex-col p-5 transition hover:border-gold-500 hover:shadow-[var(--shadow-lift)]">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {!own && (
            <p className="mb-1 flex items-center gap-1 text-sm text-ink-600">
              {c.organization.name}
              {c.organization.verification_status === 'verified' && <BadgeCheck className="size-4 shrink-0 text-gold-600" aria-label={C.verifiedOrg} />}
            </p>
          )}
          <h2 className="text-[1.1875rem] font-bold leading-snug">
            <Link href={participating ? `/workspace/${c.id}` : `/challenges/${c.id}`} transitionTypes={['navegar']} className="after:absolute after:inset-0 after:rounded-[var(--radius-card)]">{c.title}</Link>
          </h2>
        </div>
        {student && c.match && !participating && (
          <span title={fmt(C.fit, { n: c.match.score })} className="shrink-0"><HexProgress value={c.match.score} label={c.match.score} size={58} /></span>
        )}
      </div>
      {c.summary && <p className="mt-2 line-clamp-2 text-[15px] text-ink-700">{c.summary}</p>}
      <p className="mt-3 text-sm text-ink-600">{facts.join(DOT)}</p>
      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {student
            ? participating ? <Badge tone={c.my_assignment === 'completed' ? 'dark' : 'success'}>{t.status.assignment[c.my_assignment!]}</Badge>
              : c.my_application ? <StatusBadge status={c.my_application} label={fmt(C.appliedStatus, { status: t.status.application[c.my_application].toLowerCase() })} />
                : <>{c.status !== 'recruiting' && <StatusBadge status={c.status} label={t.status.challenge[c.status]} />}<Badge tone={c.compensation_type === 'none' ? 'neutral' : 'gold'}>{t.enums.compensation[c.compensation_type]}</Badge></>
            : <><StatusBadge status={c.status} label={t.status.challenge[c.status]} />{news ? <Badge tone="warning">{news}</Badge> : <Badge>{fmt(C.places, { n: c.counts?.participants ?? 0, max: c.max_participants })}</Badge>}</>}
        </span>
        <ArrowRight className="size-5 shrink-0 text-ink-400 transition group-hover:translate-x-1 group-hover:text-gold-600" aria-hidden />
      </div>
    </article>
  );
}
