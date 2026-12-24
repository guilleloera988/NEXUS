import { Languages } from 'lucide-react';
import { setLocale } from '@/actions/locale';
import { QuickForm } from '@/components/ui/quick-form';
import type { Locale } from '@/lib/i18n';

/** Progressive-enhancement language toggle (works without JavaScript). */
export function LocaleSwitch({ locale, tone = 'light' }: { locale: Locale; tone?: 'light' | 'dark' }) {
  const next: Locale = locale === 'es' ? 'en' : 'es';
  return (
    <QuickForm action={setLocale} values={{ locale: next }}>
      <button type="submit" lang={next} aria-label={next === 'en' ? 'EN: switch to English' : 'ES: cambiar a español'}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-[4px] px-2.5 text-sm font-bold uppercase ${tone === 'dark' ? 'text-ink-300 hover:bg-white/10 hover:text-white' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-950'}`}>
        <Languages className="size-4" aria-hidden /> {next}
      </button>
    </QuickForm>
  );
}
