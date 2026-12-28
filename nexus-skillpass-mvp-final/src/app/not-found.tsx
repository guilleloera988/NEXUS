import Link from 'next/link';
import { Compass } from 'lucide-react';
import { BrandLink } from '@/components/ui/brand';
import { HexIcon } from '@/components/ui/primitives';
import { getMessages } from '@/lib/i18n/server';

export default async function NotFound() {
  const { t } = await getMessages();
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <div className="mb-8 flex justify-center"><BrandLink /></div>
        <HexIcon className="h-16"><Compass className="size-7" /></HexIcon>
        <h1 className="mt-5 text-3xl font-extrabold">{t.errors.notFoundTitle}</h1>
        <p className="mt-2 text-ink-700">{t.errors.notFoundText}</p>
        <Link href="/" className="btn-primary mt-6">{t.errors.goHome}</Link>
        <p className="mt-5 text-[15px] text-ink-600">{t.errors.notFoundHelp} <Link href="/help" className="link">{t.errors.getHelp}</Link></p>
      </div>
    </main>
  );
}
