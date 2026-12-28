import 'server-only';
import { captchaSiteKey } from './env';
import { AppError } from './errors';

/**
 * The Cloudflare Turnstile token a form sent (`captcha_token`, put there by components/captcha.tsx), for Supabase
 * Auth to verify. While CAPTCHA is on (TURNSTILE_SITE_KEY) a request without one never reaches Supabase; while it is
 * off there is nothing to send.
 */
export function captchaToken(fd: FormData): string | undefined {
  if (!captchaSiteKey()) return undefined;
  const value = fd.get('captcha_token');
  const token = typeof value === 'string' ? value.trim() : '';
  // Turnstile tokens are at most 2,048 characters.
  if (!token || token.length > 4096) throw new AppError('captcha_required', 400);
  return token;
}
