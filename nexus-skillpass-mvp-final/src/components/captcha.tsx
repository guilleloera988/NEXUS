'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n/client';

/** The part of Cloudflare Turnstile's browser API the forms use (explicit rendering). */
type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string | null | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<Turnstile> | null = null;

/**
 * Loads Turnstile once per page. The page's CSP trusts it because the app's own script adds it ('strict-dynamic');
 * it also gets the page's nonce, which is what Cloudflare documents.
 */
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      // A later form may try again (the network may come back).
      loading = null;
      script.remove();
      reject(new Error('turnstile_unavailable'));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    if (nonce) script.nonce = nonce;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * The check itself: Turnstile draws it in `box`, and its token goes in the hidden `captcha_token` field, which the
 * server action passes to Supabase Auth. A token works once, so a new attempt (`attempt` changes) asks for a new one.
 */
function Captcha({ siteKey, attempt, token, onToken }: {
  siteKey: string; attempt?: number; token: string; onToken: (token: string) => void;
}) {
  const { t, locale } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [problem, setProblem] = useState<'load' | 'check' | null>(null);
  // Turnstile keeps the callbacks it was given; they reach the latest onToken through this ref.
  const report = useRef(onToken);
  useEffect(() => {
    report.current = onToken;
  });

  useEffect(() => {
    let cancelled = false;
    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !box.current) return;
        widget.current = turnstile.render(box.current, {
          sitekey: siteKey,
          language: locale,
          theme: 'light',
          size: 'flexible',
          // The form's own hidden field carries the token.
          'response-field': false,
          callback: (value: string) => {
            setProblem(null);
            report.current(value);
          },
          // Turnstile renews an expired token by itself; until then there is none to send.
          'expired-callback': () => report.current(''),
          'error-callback': () => {
            report.current('');
            setProblem('check');
          },
        }) ?? null;
      },
      () => {
        if (!cancelled) setProblem('load');
      },
    );
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, locale]);

  useEffect(() => {
    // Each attempt spends the token (Supabase verifies it even when the password is wrong): ask for a new one.
    if (attempt !== undefined && widget.current) window.turnstile?.reset(widget.current);
  }, [attempt]);

  return (
    <div>
      <div ref={box} className="min-h-[65px]" role="group" aria-label={t.auth.captcha.label} />
      <input type="hidden" name="captcha_token" value={token} />
      {problem && <p role="alert" className="help text-danger-700">{problem === 'load' ? t.auth.captcha.loadFailed : t.auth.captcha.failed}</p>}
    </div>
  );
}

/**
 * CAPTCHA for a form that reaches Supabase Auth. Without a site key (TURNSTILE_SITE_KEY unset) it renders nothing and
 * never blocks. With one, `field` goes inside the form and `ready` says whether there is a fresh token to send.
 * `attempt` is the form's last result time (`state.at`): a token issued before the last attempt was already spent.
 */
export function useCaptcha(siteKey: string | null | undefined, attempt: number | undefined) {
  const [issued, setIssued] = useState<{ token: string; attempt: number | undefined }>({ token: '', attempt: undefined });
  const token = issued.attempt === attempt ? issued.token : '';
  const field = siteKey
    ? <Captcha siteKey={siteKey} attempt={attempt} token={token} onToken={(value) => setIssued({ token: value, attempt })} />
    : null;
  return { field, ready: !siteKey || token !== '' };
}
