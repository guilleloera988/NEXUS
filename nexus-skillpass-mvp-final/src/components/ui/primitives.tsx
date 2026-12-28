import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { initials } from '@/lib/format';
import { TabStrip } from './interactive';

export type Tone = 'neutral' | 'gold' | 'success' | 'warning' | 'danger' | 'info' | 'dark';

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`badge-${tone} ${className}`}>{children}</span>;
}

const TONES: Record<string, Tone> = {
  // challenge
  draft: 'neutral', published: 'info', recruiting: 'gold', active: 'success', under_review: 'warning', completed: 'dark', archived: 'neutral',
  // evidence / vath / applications / requests / outcomes
  submitted: 'info', reviewed: 'warning', approved: 'success', rejected: 'danger', verified: 'success', adjusted: 'warning',
  shortlisted: 'gold', accepted: 'success', withdrawn: 'neutral', pending: 'warning', cancelled: 'neutral',
  partially_approved: 'warning', changes_requested: 'warning', revoked: 'danger',
  todo: 'neutral', in_progress: 'info', done: 'success', open: 'warning', investigating: 'info', resolved: 'success', dismissed: 'neutral',
};
export const toneFor = (status: string | null | undefined): Tone => (status ? TONES[status] ?? 'neutral' : 'neutral');

export function StatusBadge({ status, label }: { status: string | null | undefined; label: string }) {
  return <Badge tone={toneFor(status)}>{label}</Badge>;
}

export function PageHeader({ kicker, title, subtitle, actions }: { kicker?: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {kicker && <p className="kicker mb-1">{kicker}</p>}
        <h1 className="text-[1.75rem] font-extrabold leading-tight sm:text-[2.125rem]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-ink-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * Wide content (a table) that scrolls sideways in its own box, by touch, wheel or keyboard. `relative` is what keeps the
 * page from growing as wide as the table: it holds the hidden labels (sr-only) inside, which are positioned absolutely.
 */
export function ScrollArea({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0}
      className={`relative overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold-400 ${className}`}>
      {children}
    </div>
  );
}

/** `scrollLabel` makes the body a ScrollArea with that name (tables). */
export function Card({ title, action, children, className = '', bodyClassName, id, scrollLabel }: {
  title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; id?: string; scrollLabel?: string;
}) {
  const header = Boolean(title || action);
  return (
    <section className={`card min-w-0 ${className}`} id={id} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {header && (
        <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
          {title && <h2 id={id ? `${id}-title` : undefined} className="min-w-0 text-lg font-bold leading-snug">{title}</h2>}
          {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
        </header>
      )}
      {scrollLabel ? <ScrollArea label={scrollLabel}>{children}</ScrollArea> : <div className={bodyClassName ?? (header ? 'px-5 pb-5 sm:px-6 sm:pb-6' : 'card-pad')}>{children}</div>}
    </section>
  );
}

/** One topic of a page about settings: what it is on the left, what one does about it on the right. */
export function SettingsSection({ id, title, text, action, children }: { id?: string; title: string; text?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="grid scroll-mt-20 gap-4 border-t border-ink-200 py-8 first:border-t-0 first:pt-0 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 id={id ? `${id}-title` : undefined} className="text-lg font-bold leading-snug">{title}</h2>
        {text && <p className="mt-1 text-[15px] text-ink-600">{text}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export interface Figure { label: string; value: ReactNode; hint?: ReactNode; href?: string; accent?: boolean }

/** The numbers of a screen, in one strip: they inform, they do not compete with what there is to do. */
export function Figures({ items, className = '' }: { items: Figure[]; className?: string }) {
  const columns = items.length > 4 ? Math.ceil(items.length / 2) : items.length;
  return (
    <ul style={{ '--c': columns } as CSSProperties}
      className={`card grid grid-cols-2 gap-px overflow-hidden bg-ink-200 sm:grid-cols-[repeat(var(--c),minmax(0,1fr))] [&>li:last-child:nth-child(odd)]:max-sm:col-span-2 ${className}`}>
      {items.map((item) => {
        const body = (
          <>
            <span className={`figure block text-[1.75rem] leading-none sm:text-[2rem] ${item.accent ? 'text-gold-700' : 'text-ink-950'}`}>{item.value}</span>
            <span className="mt-1.5 block text-sm font-semibold leading-snug text-ink-700">{item.label}</span>
            {item.hint && <span className="mt-0.5 block text-[13px] leading-snug text-ink-500">{item.hint}</span>}
          </>
        );
        return (
          <li key={item.label} className="min-w-0 bg-white">
            {item.href ? <Link href={item.href} className="block h-full px-5 py-4 transition hover:bg-gold-50">{body}</Link> : <div className="h-full px-5 py-4">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** An icon in a cell of the honeycomb. */
export function HexIcon({ children, className = 'h-14', tone = 'dark' }: { children: ReactNode; className?: string; tone?: 'dark' | 'gold' | 'neutral' | 'danger' | 'success' }) {
  const tones = { dark: 'bg-ink-950 text-gold-400', gold: 'bg-gold-400 text-ink-950', neutral: 'bg-ink-200 text-ink-700', danger: 'bg-danger-600 text-white', success: 'bg-success-600 text-white' }[tone];
  return <span className={`hex inline-grid shrink-0 place-items-center ${tones} ${className}`} aria-hidden>{children}</span>;
}

/** What to do now: one card, one action. `aside` is for what goes with it (a route, a number). */
export function NextStep({ label, title, text, action, aside }: { label: string; title: string; text?: ReactNode; action?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card-dark negra" aria-label={label}>
      <div className="panal absolute inset-0" aria-hidden />
      <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gold-400">{label}</p>
          <h2 className="mt-1 max-w-xl text-2xl font-extrabold leading-tight text-white sm:text-[1.75rem]">{title}</h2>
          {text && <p className="mt-2 max-w-xl text-ink-300">{text}</p>}
          {action && <div className="mt-5 flex flex-wrap gap-2.5 max-sm:[&_.btn-lg]:w-full">{action}</div>}
        </div>
        {aside && <div className="min-w-0">{aside}</div>}
      </div>
    </section>
  );
}

export interface RouteStep { label: string; state: 'done' | 'now' | 'next' }

/** The way from a challenge to a credential, as cells on a circuit line. */
export function Route({ steps, label, dark = false }: { steps: RouteStep[]; label: string; dark?: boolean }) {
  return (
    <ol aria-label={label} className="flex">
      {steps.map((step, i) => (
        <li key={step.label} aria-current={step.state === 'now' ? 'step' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          {i > 0 && <span aria-hidden className={`absolute right-1/2 top-5 h-0.5 w-full -translate-y-1/2 ${step.state === 'next' ? (dark ? 'bg-ink-700' : 'bg-ink-200') : 'bg-gold-400'}`} />}
          <span aria-hidden className={`hex relative z-[1] grid h-10 place-items-center text-sm font-bold font-display ${step.state === 'next' ? (dark ? 'bg-ink-700 text-ink-300' : 'bg-ink-200 text-ink-600') : 'bg-gold-400 text-ink-950'}`}>
            {step.state === 'done' ? <Check className="size-4.5" strokeWidth={3} /> : i + 1}
          </span>
          <span className={`px-0.5 text-[13px] leading-tight ${step.state === 'now' ? `font-bold ${dark ? 'text-white' : 'text-ink-950'}` : dark ? 'text-ink-300' : 'text-ink-600'}`}>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** `page` is for when this is all there is on the page: its title is then the page's own heading. */
export function EmptyState({ icon, title, text, action, page = false }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode; page?: boolean }) {
  const Title = page ? 'h1' : 'p';
  return (
    <div className="relative isolate flex flex-col items-center justify-center overflow-hidden rounded-[var(--radius-card)] border border-ink-200 bg-white px-6 py-12 text-center">
      <div className="panal-claro absolute inset-0 -z-10" aria-hidden />
      {icon && <HexIcon className="mb-4 h-14">{icon}</HexIcon>}
      <Title className={`font-display font-bold text-ink-950 ${page ? 'text-3xl' : 'text-lg'}`}>{title}</Title>
      {text && <p className="mt-1 max-w-md text-ink-600">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className = '' }: { tone?: 'info' | 'warning' | 'success' | 'danger' | 'gold'; title?: string; children?: ReactNode; className?: string }) {
  const styles = {
    info: 'border-ink-200 bg-ink-100 text-ink-700',
    warning: 'border-warning-700/20 bg-warning-50 text-warning-700',
    success: 'border-success-600/20 bg-success-50 text-success-700',
    danger: 'border-danger-600/25 bg-danger-50 text-danger-700',
    gold: 'border-gold-400 bg-gold-50 text-gold-800',
  }[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-[4px] border px-4 py-3 text-[15px] ${styles} ${className}`}>
      {title && <p className="font-bold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
    </div>
  );
}

export function Avatar({ name, size = 'md', tone = 'gold' }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl'; tone?: 'gold' | 'dark' }) {
  const sizes = { sm: 'h-9 text-xs', md: 'h-11 text-sm', lg: 'h-16 text-lg', xl: 'h-24 text-2xl' }[size];
  return <span className={`hex grid shrink-0 place-items-center font-display font-bold ${sizes} ${tone === 'gold' ? 'bg-gold-400 text-ink-950' : 'bg-ink-950 text-gold-300'}`} aria-hidden>{initials(name)}</span>;
}

/** A line that advances and ends in a circuit node. */
export function ProgressBar({ value, max = 100, label, tone = 'gold' }: { value: number; max?: number; label?: string; tone?: 'gold' | 'success' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const [line, node] = tone === 'success' ? ['bg-success-600', 'border-success-600'] : ['bg-gold-500', 'border-gold-500'];
  return (
    <div className="relative h-3 w-full" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-label={label}>
      <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink-200" />
      <span className="crecer absolute left-0 top-1/2 h-[3px] -translate-y-1/2" style={{ width: `${pct}%` }}>
        <span className={`absolute inset-y-0 left-0 right-1.5 ${line}`} />
        <span className={`absolute right-0 top-1/2 size-3 -translate-y-1/2 rounded-full border-[2.5px] bg-white ${pct > 0 ? node : 'translate-x-full border-ink-300'}`} />
      </span>
    </div>
  );
}

/** How much of something is done, around a cell. `dark` is for black surfaces. */
export function HexProgress({ value, max = 100, size = 112, label, sublabel, dark = false }: { value: number; max?: number; size?: number; label: ReactNode; sublabel?: string; dark?: boolean }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const d = 'M50 5 90.7 28.5v47L50 99 9.3 75.5v-47Z';
  return (
    <div className="relative inline-grid shrink-0 place-items-center" style={{ width: size * 0.92, height: size }}>
      <svg viewBox="4 0 92 104" className="absolute inset-0 size-full" fill="none" strokeWidth="7" strokeLinejoin="round" aria-hidden>
        <path d={d} stroke={dark ? 'var(--color-ink-700)' : 'var(--color-ink-200)'} />
        {pct > 0 && <path d={d} stroke="var(--color-gold-400)" pathLength={100} strokeDasharray={`${pct} 100`} />}
      </svg>
      <div className="relative text-center">
        <div className={`figure leading-none ${size < 72 ? 'text-sm' : 'text-2xl'} ${dark ? 'text-white' : 'text-ink-950'}`}>{label}</div>
        {sublabel && <div className={`mt-0.5 text-xs ${dark ? 'text-ink-300' : 'text-ink-500'}`}>{sublabel}</div>}
      </div>
    </div>
  );
}

export function LinkTabs({ tabs, active, label }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string; label: string }) {
  return (
    <TabStrip label={label} active={active}>
      <ul className="flex min-w-max gap-4 border-b border-ink-200 px-1 sm:gap-5">
        {tabs.map((tab) => {
          const current = tab.key === active;
          return (
            <li key={tab.key}>
              <Link href={tab.href} scroll={false} aria-current={current ? 'page' : undefined}
                className={`relative -mb-px inline-flex min-h-11 items-center gap-1.5 text-sm transition sm:gap-2 sm:text-[15px] ${current ? 'font-bold text-ink-950' : 'font-semibold text-ink-600 hover:text-ink-950'}`}>
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && <span className={`figure rounded-[3px] px-1.5 text-xs leading-5 ${current ? 'bg-gold-400 text-ink-950' : 'bg-ink-200 text-ink-700'}`}>{tab.count}</span>}
                {current && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-gold-400" aria-hidden />}
              </Link>
            </li>
          );
        })}
      </ul>
    </TabStrip>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-[13px] text-ink-500">{item.label}</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
