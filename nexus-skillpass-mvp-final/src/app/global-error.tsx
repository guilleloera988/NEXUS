'use client';

import { useEffect } from 'react';
import { sendClientError } from '@/lib/client-error';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

// Last-resort boundary (renders outside the root layout, so no i18n provider is available).
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { if (!error.digest) sendClientError(error, 'boundary'); }, [error]);
  return (
    <html lang="es">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, background: '#f7f7f5' }}>
        <main style={{ textAlign: 'center', padding: 24 }}>
          <h1 style={{ fontSize: 24 }}>Algo salió mal · Something went wrong</h1>
          <p style={{ color: '#5c5c67' }}>Intenta de nuevo · Please try again.</p>
          <p style={{ color: '#5c5c67', fontSize: 13 }}>
            Soporte · Support: <a href={supportMailto(error.digest ? `Error en SkillPass (ref ${error.digest})` : 'Error en SkillPass')} style={{ color: '#08080a' }}>{SUPPORT_EMAIL}</a>
            {error.digest && <><br />ref: {error.digest}</>}
          </p>
          <button type="button" onClick={reset} style={{ marginTop: 16, padding: '10px 18px', borderRadius: 12, border: 0, background: '#08080a', color: '#fff', fontWeight: 600 }}>
            Reintentar · Retry
          </button>
        </main>
      </body>
    </html>
  );
}
