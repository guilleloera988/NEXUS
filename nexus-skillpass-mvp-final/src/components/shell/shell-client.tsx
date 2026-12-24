'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity, AlertTriangle, Award, Bell, BookOpen, Briefcase, Building2, ChartColumn, CheckCircle2, ChevronsUpDown, Home, Languages, LifeBuoy, List, LogOut, Menu,
  Shield, Target, User, Users, X,
} from 'lucide-react';
import { logout } from '@/actions/auth';
import { setLocale } from '@/actions/locale';
import { BrandLink } from '@/components/ui/brand';
import { Avatar } from '@/components/ui/primitives';
import { QuickForm } from '@/components/ui/quick-form';
import { useI18n } from '@/lib/i18n/client';
import type { NavIcon, NavItem } from './nav';

const ICONS: Record<NavIcon, typeof Home> = {
  home: Home, target: Target, user: User, badge: Award, check: CheckCircle2, users: Users, building: Building2, bell: Bell,
  chart: ChartColumn, shield: Shield, list: List, award: Award, alert: AlertTriangle, book: BookOpen, briefcase: Briefcase, activity: Activity, help: LifeBuoy,
};

/** Picks the single most specific nav item for the current URL. */
function useActiveHref(items: NavItem[]) {
  const pathname = usePathname();
  const search = useSearchParams();
  let best: { href: string; score: number } = { href: '', score: 0 };
  for (const item of items) {
    const [path, query] = item.href.split('?');
    let score = 0;
    if (query) {
      const [key, value] = query.split('=');
      if (pathname === path && search.get(key) === value) score = 300 + path.length;
      else if ((item.match ?? []).some((m) => pathname.startsWith(m) && m !== path)) score = 40 + path.length;
    } else if (pathname === path) score = 200 + path.length;
    else if (path !== '/dashboard' && pathname.startsWith(`${path}/`)) score = 100 + path.length;
    else if ((item.match ?? []).some((m) => pathname.startsWith(m))) score = 20;
    if (score > best.score) best = { href: item.href, score };
  }
  return best.href;
}

/** Navigations that change the content of the page: the menu stays put and the content fades (globals.css). */
export const MOVE = ['navegar'];

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const activeHref = useActiveHref(items);
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === activeHref;
        return (
          <li key={item.href}>
            <Link href={item.href} transitionTypes={MOVE} onClick={onNavigate} aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-11 items-center gap-3 rounded-[4px] px-3 text-[15px] transition-colors ${active ? 'bg-ink-800 font-bold text-gold-400' : 'font-semibold text-ink-300 hover:bg-ink-900 hover:text-white'}`}>
              {active && <span className="absolute inset-y-2 left-0 w-[3px] bg-gold-400" aria-hidden />}
              <Icon className="size-[18px] shrink-0" aria-hidden />
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge ? <span className="figure rounded-[3px] bg-gold-400 px-1.5 text-xs leading-5 text-ink-950">{item.badge}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Menus({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const secondary = items.filter((item) => item.secondary);
  return (
    <>
      <NavList items={items.filter((item) => !item.secondary)} onNavigate={onNavigate} />
      {secondary.length > 0 && <div className="mt-auto border-t border-ink-800 pt-3"><NavList items={secondary} onNavigate={onNavigate} /></div>}
    </>
  );
}

export function Sidebar({ items, footer }: { items: NavItem[]; footer: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <aside style={{ viewTransitionName: 'menu' }} className="negra no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-ink-950 lg:flex">
      <div className="flex h-18 shrink-0 items-center px-5"><BrandLink tone="light" href="/dashboard" /></div>
      <nav aria-label={t.nav.mainNav} className="flex flex-1 flex-col overflow-y-auto px-3 py-3"><Menus items={items} /></nav>
      <div className="border-t border-ink-800 p-2">{footer}</div>
    </aside>
  );
}

/** On phones the places one goes to most are always under the thumb; the rest, in the menu. */
export function BottomNav({ items, footer }: { items: NavItem[]; footer: React.ReactNode }) {
  const { t } = useI18n();
  const activeHref = useActiveHref(items);
  const main = items.filter((item) => item.short).slice(0, 4);
  return (
    <div style={{ viewTransitionName: 'menu-inferior' }} className="negra no-print fixed inset-x-0 bottom-0 z-30 border-t border-ink-800 bg-ink-950 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <nav aria-label={t.nav.quickNav} className="mx-auto grid max-w-lg grid-cols-5">
        {main.map((item) => {
          const Icon = ICONS[item.icon];
          const active = item.href === activeHref;
          return (
            <Link key={item.href} href={item.href} transitionTypes={MOVE} aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? 'text-gold-400' : 'text-ink-300'}`}>
              {active && <span className="absolute inset-x-4 top-0 h-[3px] bg-gold-400" aria-hidden />}
              <span className="relative">
                <Icon className="size-5" aria-hidden />
                {item.badge ? <span className="figure absolute -right-3 -top-1.5 rounded-[3px] bg-gold-400 px-1 text-[11px] leading-4 text-ink-950">{item.badge}</span> : null}
              </span>
              {item.short}
            </Link>
          );
        })}
        <MobileNav items={items} footer={footer} />
      </nav>
    </div>
  );
}

function MobileNav({ items, footer }: { items: NavItem[]; footer: React.ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) { setLastPath(pathname); setOpen(false); }
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // While the menu is open it behaves as a modal dialog: focus moves into it and stays there (Tab wraps), Escape
  // closes it, the page behind does not scroll, and focus goes back to the menu button when it closes.
  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-label={t.nav.openMenu} aria-expanded={open} aria-controls="mobile-nav"
        className="flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold text-ink-300">
        <Menu className="size-5" aria-hidden /> {t.nav.short.menu}
      </button>
      {/* In the body: a fixed layer stays inside an ancestor with a filter or a transition of its own. */}
      {open && createPortal(
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t.nav.mainNav}>
          <button type="button" tabIndex={-1} className="absolute inset-0 bg-ink-950/60" aria-label={t.nav.closeMenu} onClick={() => setOpen(false)} />
          <div ref={panelRef} id="mobile-nav" className="negra absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-ink-950 shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between px-4">
              <BrandLink tone="light" href="/dashboard" compact />
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-[4px] text-ink-300 hover:bg-ink-800" aria-label={t.nav.closeMenu}><X className="size-5" aria-hidden /></button>
            </div>
            <nav className="flex flex-1 flex-col overflow-y-auto px-3 py-2"><Menus items={items} onNavigate={() => setOpen(false)} /></nav>
            <div className="border-t border-ink-800 p-4">{footer}</div>
          </div>
        </div>, document.body)}
    </>
  );
}

/** The account: in the sidebar it opens upwards, with the name; in the header of phones, downwards. */
export function UserMenu({ name, detail, links, compact = false }: { name: string; detail: string; links: { href: string; label: string }[]; compact?: boolean }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const other = locale === 'es' ? 'en' : 'es';
  const row = 'flex min-h-11 w-full items-center gap-2.5 px-4 text-left text-[15px]';
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu"
        className={`flex items-center gap-2.5 rounded-[4px] ${compact ? 'min-h-11 px-1.5' : 'w-full p-2 text-left hover:bg-ink-800'}`}>
        <Avatar name={name} size="sm" />
        <span className="sr-only">{t.nav.userMenu}</span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-white">{name}</span>
              <span className="block truncate text-[13px] text-ink-300">{detail}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-ink-400" aria-hidden />
          </>
        )}
      </button>
      {open && (
        <div role="menu" className={`absolute z-40 w-60 overflow-hidden rounded-[6px] border border-ink-200 bg-white py-1 text-ink-900 shadow-xl ${compact ? 'right-0 mt-2' : 'bottom-full left-0 mb-2'}`}>
          {links.map((l) => (
            <Link key={l.href} role="menuitem" href={l.href} transitionTypes={MOVE} onClick={() => setOpen(false)} className={`${row} hover:bg-ink-100`}>{l.label}</Link>
          ))}
          <QuickForm action={setLocale} values={{ locale: other }}>
            <button type="submit" role="menuitem" lang={other} className={`${row} hover:bg-ink-100`}><Languages className="size-4 text-ink-500" aria-hidden /> {other === 'en' ? 'Switch to English' : 'Cambiar a español'}</button>
          </QuickForm>
          <QuickForm action={logout} values={{}} className="mt-1 border-t border-ink-200 pt-1">
            <button type="submit" role="menuitem" className={`${row} font-semibold text-danger-700 hover:bg-danger-50`}><LogOut className="size-4" aria-hidden /> {t.nav.signOut}</button>
          </QuickForm>
        </div>
      )}
    </div>
  );
}
