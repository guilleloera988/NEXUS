import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { HexIcon } from '@/components/ui/primitives';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.publicPages.verifyTitle };
}

export default async function VerifyPage({ searchParams }: PageProps<'/verify'>) {
  const params = await searchParams;
  const code = typeof params.code === 'string' ? params.code.trim().toUpperCase() : '';
  if (code) redirect(`/verify/${encodeURIComponent(code.slice(0, 40))}`);
  const { t } = await getMessages();
  const P = t.publicPages;
  return (
    <>
      <PublicHeader />
      <main id="main" className="relative isolate overflow-hidden">
        <div className="panal-claro absolute inset-0 -z-10" aria-hidden />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:py-24">
          <HexIcon className="h-16"><ShieldCheck className="size-7" /></HexIcon>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">{P.verifyTitle}</h1>
          <p className="mt-3 text-lg text-ink-700">{P.verifyText}</p>
          <form method="get" className="mt-8">
            <label htmlFor="code" className="label">{P.enterCode}</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input id="code" name="code" required placeholder={P.codePlaceholder} className="input min-h-13 font-mono text-lg uppercase" maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
              <button type="submit" className="btn-primary btn-lg">{P.verifyButton}</button>
            </div>
          </form>
          <p className="mt-3 text-[15px] text-ink-600">{t.certificate.verifyHint}</p>
          <p className="mt-10 border-t border-ink-200 pt-4 text-sm text-ink-600">{P.howVerifiedText} {P.notOfficial}</p>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
