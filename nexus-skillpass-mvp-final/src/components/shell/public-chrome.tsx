import Link from 'next/link';
import { BrandLink } from '@/components/ui/brand';
import { getMe } from '@/lib/server/backend';
import { getMessages } from '@/lib/i18n/server';
import { legalEntity } from '@/lib/legal/config';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';
import { LocaleSwitch } from './locale-switch';

/** `progress`: the line that shows how far down a long page one is. */
export async function PublicHeader({ progress = false }: { progress?: boolean }) {
  const { t, locale } = await getMessages();
  const me = await getMe().catch(() => null);
  const link = 'min-h-11 items-center px-2.5 text-[15px] font-semibold text-ink-300 transition-colors hover:text-gold-400';
  return (
    <header style={{ viewTransitionName: 'encabezado' }} className={`negra no-print sticky top-0 z-40 bg-ink-950 ${progress ? 'avance-de-pagina' : ''}`}>
      <div className="mx-auto flex h-16 max-w-[80rem] items-center justify-between gap-3 px-4 sm:h-18 sm:px-10">
        <BrandLink tone="light" responsive />
        <nav aria-label={t.nav.mainNav} className="flex items-center gap-1">
          <Link href="/verify" className={`hidden md:inline-flex ${link}`}>{t.nav.verify}</Link>
          <Link href="/demo" className={`hidden sm:inline-flex ${link}`}>{t.nav.demo}</Link>
          <LocaleSwitch locale={locale} tone="dark" />
          {me ? (
            <Link href="/dashboard" className="btn-primary btn-sm ml-1">{t.nav.dashboard}</Link>
          ) : (
            <>
              <Link href="/login" className={`inline-flex ${link}`}><span className="sm:hidden">{t.nav.signInShort}</span><span className="hidden sm:inline">{t.nav.signIn}</span></Link>
              <Link href="/signup" className="btn-primary btn-sm ml-1">{t.nav.signUp}</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export async function PublicFooter() {
  const { t } = await getMessages();
  const legal = legalEntity();
  const groups = [
    { title: 'SkillPass', links: [['/demo', t.nav.demo], ['/verify', t.nav.verify], ['/competencies', t.nav.framework], ['/help', t.nav.help]] },
    { title: t.nav.account, links: [['/signup', t.nav.signUp], ['/login', t.nav.signIn], ...(legal ? [['/legal/privacy', t.legal.privacy], ['/legal/terms', t.legal.terms]] : [])] },
  ];
  return (
    <footer className="negra no-print bg-ink-950 text-[15px] text-ink-300">
      <div className="mx-auto grid max-w-[80rem] grid-cols-2 gap-x-6 gap-y-10 px-5 py-14 sm:px-10 lg:grid-cols-[1.7fr_1fr_1fr_1.2fr] lg:gap-10">
        <div className="col-span-2 lg:col-span-1">
          <BrandLink tone="light" />
          <p className="mt-4 max-w-sm">{t.brand.tagline} {t.landing.origin}</p>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-ink-400">{t.landing.footerDisclaimer} {t.vath.disclaimer}</p>
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <h2 className="mb-2 font-sans text-[15px] font-bold tracking-normal text-white">{g.title}</h2>
            <ul>{g.links.map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-9 items-center hover:text-gold-400">{label}</Link></li>)}</ul>
          </nav>
        ))}
        <div className="max-lg:col-span-2">
          <h2 className="mb-2 font-sans text-[15px] font-bold tracking-normal text-white">{t.help.footerSupport}</h2>
          <a href={supportMailto(t.help.contact.mailSubject)} className="inline-flex min-h-9 items-center underline underline-offset-4 hover:text-gold-400">{SUPPORT_EMAIL}</a>
          <p className="mt-2"><a href="https://aindev.com.mx" target="_blank" rel="noopener" className="inline-flex min-h-9 items-center hover:text-gold-400">{t.brand.madeBy}</a></p>
        </div>
      </div>
      <p className="border-t border-ink-800 px-5 py-5 text-center text-[13px] text-ink-400">© {new Date().getFullYear()} AINDEV TECH · SkillPass by AINDEV NEXUS</p>
    </footer>
  );
}
