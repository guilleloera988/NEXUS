'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/action-state';
import { LOCALE_COOKIE, isLocale } from '@/lib/i18n';

export async function setLocale(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const locale = fd.get('locale');
  if (!isLocale(locale)) return { ok: false, error: 'invalid_data', at: Date.now() };
  (await cookies()).set(LOCALE_COOKIE, locale, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  revalidatePath('/', 'layout');
  return { ok: true, at: Date.now() };
}
