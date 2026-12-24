import Link from 'next/link';
import { BadgeCheck } from 'lucide-react';
import { BrandLink } from '@/components/ui/brand';
import { LocaleSwitch } from '@/components/shell/locale-switch';
import { getMessages } from '@/lib/i18n/server';

/** Signing in and up: the form, and beside it (above it on phones) why one is here. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t, locale } = await getMessages();
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:grid-rows-1">
      <aside className="negra relative overflow-hidden bg-ink-950 text-white lg:flex lg:flex-col lg:p-12">
        <div className="panal absolute inset-0" aria-hidden />
        <div className="relative flex h-16 items-center justify-between px-4 sm:px-8 lg:h-auto lg:p-0">
          <BrandLink tone="light" />
          <Link href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-300 hover:text-white lg:hidden">{t.nav.home}</Link>
        </div>
        <div className="relative hidden max-w-lg lg:my-auto lg:block">
          <p className="revelar font-display text-6xl font-bold leading-[1.02]">{t.landing.heroTitle}</p>
          <p className="mt-6 text-lg text-ink-200">{t.landing.heroSubtitle}</p>
          <ul className="mt-9 space-y-3.5">
            {t.landing.verifiedApplied.items.map((item) => <li key={item} className="flex gap-3"><BadgeCheck className="mt-0.5 size-5 shrink-0 text-gold-400" aria-hidden />{item}</li>)}
          </ul>
        </div>
        <p className="relative hidden text-sm text-ink-300 lg:block">{t.brand.madeBy}</p>
      </aside>
      <div className="flex flex-col bg-white">
        <header className="flex items-center justify-end gap-2 px-4 pt-3 sm:px-8 lg:pt-5">
          <LocaleSwitch locale={locale} />
          <Link href="/" className="btn-ghost btn-sm hidden lg:inline-flex">{t.nav.home}</Link>
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-4 pb-12 pt-5 sm:px-8 lg:items-center lg:pt-8">
          <div className="subir w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
