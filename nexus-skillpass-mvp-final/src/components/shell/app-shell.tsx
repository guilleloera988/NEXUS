import Link from 'next/link';
import { ViewTransition, type ReactNode } from 'react';
import { Bell } from 'lucide-react';
import { exitDemo, switchPersona } from '@/actions/demo';
import { BrandLink, BrandMark, Wordmark } from '@/components/ui/brand';
import { Strip } from '@/components/ui/interactive';
import { QuickForm } from '@/components/ui/quick-form';
import { DEMO_PERSONA_KEYS, personaForUser } from '@/lib/demo-personas';
import { GUIDE_SLOT } from '@/lib/guide';
import { getMessages } from '@/lib/i18n/server';
import type { Me } from '@/lib/types';
import { GuidedDemoLoader } from './guided-demo-loader';
import { navFor } from './nav';
import { BottomNav, Sidebar, UserMenu } from './shell-client';
import { DOT } from '@/lib/format';

/** The shape of the platform while its menu arrives: whoever signs in never looks at an empty screen. */
export function ShellPlaceholder({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <div className="fixed inset-y-0 left-0 hidden w-60 bg-ink-950 lg:block"><div className="flex h-18 items-center gap-2.5 px-5"><BrandMark size={38} /><Wordmark tone="light" /></div></div>
      <div className="sticky top-0 z-20 flex h-15 items-center gap-2.5 bg-ink-950 pl-4 lg:hidden"><BrandMark size={32} /><Wordmark tone="light" compact /></div>
      <div className="lg:pl-60"><div className="mx-auto max-w-[80rem] px-4 pb-28 pt-6 sm:px-8 sm:pt-9 lg:pb-16">{children}</div></div>
      <div className="fixed inset-x-0 bottom-0 h-15 bg-ink-950 lg:hidden" />
    </div>
  );
}

export async function AppShell({ me, children, legal = false }: { me: Me; children: ReactNode; legal?: boolean }) {
  const { t } = await getMessages();
  const role = me.profile.role;
  const items = navFor(role, t, { validations: me.pending_validations, notifications: me.unread_notifications });
  const place = me.memberships[0]?.organization.name ?? me.university?.name;
  const isDemo = me.profile.is_demo;
  const persona = isDemo ? personaForUser(me.profile.id) : null;
  const detail = [t.roles[role], place].filter(Boolean).join(DOT);

  const links = [
    { href: '/profile', label: role === 'student' ? t.nav.profile : t.nav.account },
    ...(['company', 'supervisor', 'university'].includes(role) ? [{ href: '/organization', label: t.nav.organization }] : []),
    { href: '/help', label: t.nav.helpSupport },
    ...(legal ? [{ href: '/legal/privacy', label: t.legal.privacy }, { href: '/legal/terms', label: t.legal.terms }] : []),
  ];

  return (
    <div className="min-h-dvh">
      <Sidebar items={items} footer={<UserMenu name={me.profile.full_name} detail={detail} links={links} />} />
      <header style={{ viewTransitionName: 'encabezado' }} className="negra no-print sticky top-0 z-20 flex h-15 items-center gap-1 bg-ink-950 pl-4 pr-2.5 lg:hidden">
        <div className="mr-auto"><BrandLink tone="light" href="/dashboard" compact /></div>
        <Link href="/notifications" className="relative grid size-11 place-items-center text-ink-300 hover:text-white"
          aria-label={`${t.nav.notifications}${me.unread_notifications ? ` (${me.unread_notifications})` : ''}`}>
          <Bell className="size-5" aria-hidden />
          {me.unread_notifications > 0 && <span className="figure absolute right-1 top-1.5 rounded-[3px] bg-gold-400 px-1 text-[11px] leading-4 text-ink-950" aria-hidden>{me.unread_notifications}</span>}
        </Link>
        <UserMenu compact name={me.profile.full_name} detail={detail} links={links} />
      </header>
      <div className="lg:pl-60">
        {isDemo && (
          <section aria-label={t.demo.badge} className="no-print metal text-ink-950">
            {/* One row that scrolls sideways on phones, so the demo bar stays a single line. */}
            <Strip active={persona ?? ''} className="mx-auto flex max-w-[80rem] items-center gap-x-1 px-4 text-sm sm:px-8">
              <span className="shrink-0 whitespace-nowrap font-semibold">{t.demo.switchPersona}:</span>
              {DEMO_PERSONA_KEYS.map((key) => (
                <QuickForm key={key} action={switchPersona} values={{ persona: key, next: '/dashboard' }} className="shrink-0">
                  <button type="submit" disabled={key === persona} aria-pressed={key === persona}
                    className={`min-h-10 whitespace-nowrap px-2.5 ${key === persona ? 'font-bold underline decoration-2 underline-offset-[6px]' : 'hover:underline'}`}>
                    {t.roles[key]}
                  </button>
                </QuickForm>
              ))}
              <span id={GUIDE_SLOT} className="ml-auto shrink-0 pl-4" />
              <QuickForm action={exitDemo} values={{}} className="shrink-0">
                <button type="submit" className="min-h-10 whitespace-nowrap px-2 font-bold hover:underline">{t.demo.exit}</button>
              </QuickForm>
            </Strip>
          </section>
        )}
        {isDemo && <GuidedDemoLoader persona={persona} />}
        <main id="main" className="mx-auto max-w-[80rem] px-4 pb-28 pt-6 sm:px-8 sm:pt-9 lg:pb-16">
          <ViewTransition update={{ navegar: 'suave', default: 'none' }} default="none"><div>{children}</div></ViewTransition>
        </main>
      </div>
      <BottomNav items={items} footer={<p className="text-[13px] text-ink-300">{detail}</p>} />
    </div>
  );
}
