'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SupportLine } from '@/components/support-line';
import { HexIcon } from '@/components/ui/primitives';
import { sendClientError } from '@/lib/client-error';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error('[skillpass] render error', error.digest ?? error.message);
    // With a digest the server already recorded it (instrumentation.ts); without one it happened in the browser.
    if (!error.digest) sendClientError(error, 'boundary');
  }, [error]);
  const expired = /demo_expired/.test(error.message);
  return (
    <main id="main" className="grid min-h-[70vh] place-items-center px-4">
      <div className="max-w-md text-center">
        <HexIcon tone="danger" className="h-16"><AlertTriangle className="size-7" /></HexIcon>
        <h1 className="mt-5 text-3xl font-extrabold">{t.errors.title}</h1>
        <p className="mt-2 text-ink-700">{expired ? t.errors.demoExpired : t.errors.text}</p>
        {error.digest && <p className="mt-2 font-mono text-[13px] text-ink-600">ref: {error.digest}</p>}
        {/* The ref in the subject lets AINDEV find the error in Administración → Errores. */}
        {!expired && (
          <p className="mt-3 text-sm text-ink-600">
            <SupportLine template={t.errors.support} subject={error.digest ? fmt(t.errors.supportSubject, { ref: error.digest }) : t.errors.supportSubjectNoRef} />
          </p>
        )}
        <div className="mt-6 flex justify-center gap-2">
          <button type="button" onClick={reset} className="btn-primary">{t.common.retry}</button>
          <Link href={expired ? '/demo' : '/'} className="btn-outline">{expired ? t.nav.demo : t.errors.goHome}</Link>
        </div>
      </div>
    </main>
  );
}
