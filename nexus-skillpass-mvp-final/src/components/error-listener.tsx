'use client';

import { useEffect } from 'react';
import { sendClientError } from '@/lib/client-error';

/** Sends uncaught browser errors to the error log (lib/client-error.ts). Renders nothing. */
export function ErrorListener() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => sendClientError(event.error ?? event.message, 'error', event.filename ?? '');
    const onRejection = (event: PromiseRejectionEvent) => sendClientError(event.reason, 'unhandledrejection');
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return null;
}
