import 'server-only';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { DEFAULT_LOCALE, LOCALE_COOKIE, dictionaries, isLocale, type Locale } from './index';

/** The robots that draw the preview of a shared link: their own language says nothing of who will read it. */
export const PREVIEW_ROBOTS = ['facebookexternalhit', 'Facebot', 'WhatsApp', 'LinkedInBot', 'Twitterbot', 'Slackbot', 'TelegramBot', 'Discordbot', 'SkypeUriPreview'] as const;
const previewRobot = new RegExp(PREVIEW_ROBOTS.join('|'), 'i');

/** Locale from the explicit cookie, else the browser preference, else Spanish. */
export const getLocale = cache(async (): Promise<Locale> => {
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;
  const sent = await headers();
  if (previewRobot.test(sent.get('user-agent') ?? '')) return DEFAULT_LOCALE;
  const accept = sent.get('accept-language') ?? '';
  const first = accept.split(',')[0]?.trim().slice(0, 2).toLowerCase();
  return first === 'en' ? 'en' : DEFAULT_LOCALE;
});

export async function getMessages() {
  const locale = await getLocale();
  return { locale, t: dictionaries[locale] };
}
