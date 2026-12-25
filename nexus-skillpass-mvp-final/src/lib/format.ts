import { intlLocale, type Locale } from './i18n';

const TZ = 'America/Mexico_City';

/** Today (YYYY-MM-DD) where the browser is, for <input type="date">; toISOString() would give the day in UTC. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Today (YYYY-MM-DD) in central Mexico, for what the server dates: file names. */
export const mexicoToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Dates stored as YYYY-MM-DD are calendar dates: format them in UTC to avoid off-by-one. */
export function formatDate(locale: Locale, value: string | null | undefined, style: 'short' | 'long' = 'short') {
  if (!value) return '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '—';
  const text = new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric', month: style === 'long' ? 'long' : 'short', year: 'numeric', timeZone: dateOnly ? 'UTC' : TZ,
  }).format(date);
  // A short date never ends one line and starts the next.
  return style === 'short' ? text.replace(/ /g, '\u00a0') : text;
}

/** "3 mar 2026 – 5 jun 2026", or one date when both are the same day. */
export function formatPeriod(locale: Locale, start: string | null | undefined, end: string | null | undefined) {
  const [from, to] = [formatDate(locale, start), formatDate(locale, end)];
  return !end || from === to ? from : `${from} – ${to}`;
}

export function formatDateTime(locale: Locale, value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(date);
}

export function formatRelative(locale: Locale, value: string | null | undefined, now = Date.now()) {
  if (!value) return '—';
  const diff = new Date(value).getTime() - now;
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: 'auto' });
  const minutes = Math.round(diff / 60000);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return rtf.format(days, 'day');
  return formatDate(locale, value);
}

export function formatNumber(locale: Locale, value: number | string | null | undefined, digits = 0) {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number.isFinite(n) ? n : 0);
}

/** Hours with up to two decimals (VATH can be fractional: 0.25 h steps). */
export const formatHours = (locale: Locale, value: number | string | null | undefined) => formatNumber(locale, value, 2);

export function competencyName(locale: Locale, c: { name_es: string; name_en: string } | null | undefined) {
  if (!c) return '—';
  return locale === 'es' ? c.name_es : c.name_en;
}

/** The first sentence of a text, cut at a word when it is long: the title of a progress entry. */
export function headline(text: string, max = 90) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const sentence = /^.{3,}?[.!?](?=\s|$)/.exec(flat)?.[0].replace(/\.$/, '') ?? flat;
  if (sentence.length <= max) return sentence;
  return `${sentence.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

/** Whether two texts say the same thing, capitals, spaces and the final period aside. */
export function sameText(a: string, b: string) {
  const flat = (x: string) => x.replace(/\s+/g, ' ').trim().replace(/\.$/, '').toLowerCase();
  return flat(a) === flat(b);
}

export function initials(name: string) {
  return name
    .replace(/^(dr|dra|mtro|mtra|lic|ing)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Marks where a long word may break in a narrow place (soft hyphens, unseen until they are needed): before a consonant
 * and a vowel, with four letters on each side. Browsers only find these places for the languages they carry.
 */
export function breakable(text: string) {
  return text.replace(/\p{L}{11,}/gu, (word) => word.replace(/[aeiouáéíóúü](?=(?![aeiouáéíóúü])\p{L}[aeiouáéíóúü]\p{L}{2})/giu, (vowel, at: number) => (at >= 3 ? `${vowel}\u00ad` : vowel)));
}

/** Between details on one line. It stays with the word before it, so that no line starts with a dot. */
export const DOT = '\u00a0· ';

/** How to call somebody: «María», or «Ma. Guadalupe» where the first word is only an abbreviation. */
export function firstName(name: string) {
  const [first = '', second] = name.trim().split(/\s+/);
  return second && (first.endsWith('.') || first.length < 3) ? `${first} ${second}` : first;
}
