import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { ErrorListener } from '@/components/error-listener';
import { NoticeArea } from '@/components/ui/notices';
import { I18nProvider } from '@/lib/i18n/client';
import { getMessages } from '@/lib/i18n/server';
import './globals.css';

// AINDEV's two typefaces, served from here (their licenses are next to them).
const saira = localFont({ src: './fonts/saira.woff2', variable: '--font-saira', weight: '100 900', display: 'swap' });
const golos = localFont({ src: './fonts/golos.woff2', variable: '--font-golos', weight: '400 900', display: 'swap' });

function baseUrl() {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000');
  } catch {
    return new URL('http://127.0.0.1:3000');
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getMessages();
  return {
    metadataBase: baseUrl(),
    title: { default: `${t.meta.title} · ${t.landing.heroTitle}`, template: `%s · SkillPass` },
    description: t.meta.description,
    applicationName: 'SkillPass',
    openGraph: { title: t.meta.title, description: t.landing.heroSubtitle, type: 'website', locale: locale === 'es' ? 'es_MX' : 'en_US', siteName: 'SkillPass' },
    twitter: { card: 'summary_large_image', title: t.meta.title, description: t.landing.heroSubtitle },
  };
}

export const viewport: Viewport = { themeColor: '#070704', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, t } = await getMessages();
  return (
    <html lang={locale} className={`${saira.variable} ${golos.variable}`} data-scroll-behavior="smooth">
      <body className="min-h-dvh font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-ink-950 focus:px-4 focus:py-2 focus:text-white">
          {t.common.skipToContent}
        </a>
        <I18nProvider locale={locale} messages={t}>
          {children}
          <NoticeArea />
        </I18nProvider>
        <ErrorListener />
      </body>
    </html>
  );
}
