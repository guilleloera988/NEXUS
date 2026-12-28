import 'server-only';
import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { DOT, formatHours } from '@/lib/format';
import { dictionaries, fmt, plural, type Locale } from '@/lib/i18n';
import type { PublicCertificate, PublicChallenge, PublicJoinLink, PublicSkillPass, PublicVerification } from '@/lib/types';
import { appOrigin } from './env';

/*
 * The pictures WhatsApp, LinkedIn and the like show for a shared link. They are drawn here because each one says whose
 * it is: a credential, a SkillPass page, a university's invitation. Same language as the site: black, gold, honeycomb.
 */
export const SHARE_SIZE = { width: 1200, height: 630 };
export type ShareCell = { value?: string; label?: string; tone?: 'gold' | 'white' };

const BLACK = '#070704';
const GOLD = '#e3c84f';
/** The metal of the site (globals.css), from side to side and on letters. */
const METAL = 'linear-gradient(90deg, #8f5f0c, #d9b03a 14%, #f6e99c 34%, #e3c84f 52%, #cda334 68%, #f3de78 86%, #a67514)';
const METAL_LETTERS = 'linear-gradient(172deg, #fbf3b4, #e3c84f 48%, #cc9f31)';
const asset = (path: string) => readFile(join(process.cwd(), path));
/** Read once per server: three weights of the site's typefaces (fixed-weight copies, see the folder), the emblem and the golden cell. */
const assets = Promise.all([
  asset('src/app/og/fonts/saira-800.ttf'), asset('src/app/og/fonts/golos-500.ttf'), asset('src/app/og/fonts/golos-700.ttf'), asset('public/brand/skillpass-mark-128.png'),
  asset('public/brand/celda-oro.svg'),
]);
assets.catch(() => undefined);

const svg = (markup: string) => `data:image/svg+xml;base64,${Buffer.from(markup).toString('base64')}`;
const honeycomb = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><pattern id="p" width="96" height="166.277" patternUnits="userSpaceOnUse"><path fill="none" stroke="${GOLD}" stroke-opacity=".12" stroke-width="1.4" d="M48 0v27.713l48 27.712v55.426l-48 27.713v27.713M48 27.713 0 55.425v55.426l48 27.713"/></pattern></defs><rect width="1200" height="630" fill="url(#p)"/></svg>`);

const CELL = { width: 172, height: 199 };
/** Where each cell of the honeycomb goes, the center first. The seventh runs off the edge: it is only drawn, never written. */
const PLACES = [[180, 156], [90, 0], [270, 0], [0, 156], [90, 312], [270, 312], [360, 156]] as const;
/** What fits in a cell: long words in smaller type. */
const labelSize = ({ value, label = '' }: ShareCell) => {
  const longest = Math.max(...label.split(' ').map((word) => word.length));
  return value ? (longest > 12 || label.length > 18 ? 18 : 20) : longest > 11 ? 21 : 24;
};
const hexagon = (fill: string, stroke = 'none') => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 172 199"><path d="M86 1.5 170.5 50.5v98L86 197.5 1.5 148.5v-98Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/></svg>`);

function Cell({ cell, at: [left, top], gold }: { cell?: ShareCell; at: readonly [number, number]; gold: string }) {
  const tone = cell?.tone ?? 'gold';
  return (
    <div style={{ position: 'absolute', left, top, ...CELL, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 16px', textAlign: 'center', color: BLACK }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={!cell ? hexagon('#14130c', '#35322a') : tone === 'white' ? hexagon('#ffffff') : gold} width={CELL.width} height={CELL.height} style={{ position: 'absolute', left: 0, top: 0 }} />
      {cell?.value && <div style={{ fontFamily: 'Saira', fontSize: cell.label ? 62 : 74, lineHeight: 1 }}>{cell.value}</div>}
      {cell?.label && <div style={{ marginTop: cell.value ? 6 : 0, fontSize: labelSize(cell), fontWeight: 700, lineHeight: 1.12 }}>{cell.label}</div>}
    </div>
  );
}

export interface ShareImage {
  /** The short line over the title. */
  label?: string;
  title: string;
  /** In gold under the title: the project of a credential. */
  accent?: string;
  text?: string;
  /** Up to six, the most important first. */
  cells?: ShareCell[];
  /** What to do with it, next to the address of the site. */
  footer?: string;
}

export async function shareImage({ label, title, accent, text, cells = [], footer }: ShareImage, cache: 'site' | 'none') {
  const [saira, golos, golosBold, mark, cell] = await assets;
  // The size goes in the drawing itself: the engine of these pictures scales what declares one.
  const gold = svg(cell.toString('utf8').replace('<svg ', `<svg width="${CELL.width}" height="${CELL.height}" `));
  const host = new URL(appOrigin()).host;
  const size = title.length > 34 ? 56 : title.length > 26 ? 64 : 74;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: BLACK, color: '#ffffff', fontFamily: 'Golos', fontWeight: 500 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" src={honeycomb} width={1200} height={630} style={{ position: 'absolute', left: 0, top: 0 }} />
        <div style={{ position: 'absolute', left: 0, bottom: 0, width: 1200, height: 12, backgroundImage: METAL }} />
        <div style={{ position: 'absolute', left: 716, top: 54, width: 532, height: 511, display: 'flex' }}>
          {PLACES.map((at, i) => <Cell key={i} at={at} cell={i < 6 ? cells[i] : undefined} gold={gold} />)}
        </div>
        <div style={{ width: 716, height: '100%', padding: '56px 44px 52px 64px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" src={`data:image/png;base64,${mark.toString('base64')}`} width={68} height={68} />
            <div style={{ marginLeft: 16, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontFamily: 'Saira', fontSize: 36, letterSpacing: 2, lineHeight: 1 }}>SKILL<span style={{ backgroundImage: METAL_LETTERS, backgroundClip: 'text', color: 'transparent' }}>PASS</span></div>
              <div style={{ marginTop: 7, fontSize: 14, fontWeight: 700, letterSpacing: 3.6, color: '#cbc6b6' }}>BY AINDEV NEXUS</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {label && <div style={{ marginBottom: 12, fontSize: 28, fontWeight: 700, color: GOLD }}>{label}</div>}
            <div style={{ fontFamily: 'Saira', fontSize: size, lineHeight: 1.04, lineClamp: 3, display: 'block' }}>{title}</div>
            {accent && <div style={{ marginTop: 18, fontFamily: 'Saira', fontSize: 36, lineHeight: 1.14, color: GOLD, lineClamp: 2, display: 'block' }}>{accent}</div>}
            {text && <div style={{ marginTop: accent ? 10 : 18, fontSize: 28, lineHeight: 1.34, color: '#cbc6b6', lineClamp: 3, display: 'block' }}>{text}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 25 }}>
            {footer && <div style={{ display: 'flex', marginRight: 14, color: '#cbc6b6' }}>{footer}</div>}
            <div style={{ display: 'flex', fontWeight: 700 }}>{host}</div>
          </div>
        </div>
      </div>
    ),
    {
      ...SHARE_SIZE,
      fonts: [
        { name: 'Saira', data: saira, weight: 800, style: 'normal' },
        { name: 'Golos', data: golos, weight: 500, style: 'normal' },
        { name: 'Golos', data: golosBold, weight: 700, style: 'normal' },
      ],
      // Somebody's data is never kept by the CDN: they can hide their page or their credential at any moment.
      headers: { 'cache-control': cache === 'site' ? 'public, max-age=86400, s-maxage=604800' : 'private, no-store' },
    },
  );
}

/* What each kind of link says. The pictures are always in Spanish: they travel in chats, away from anybody's settings. */
const es = dictionaries.es;
const E = es.sharePreview;
const hoursCell = (hours: number | string): ShareCell => ({ value: formatHours('es', hours), label: Number(hours) === 1 ? E.hoursCell.one : E.hoursCell.other, tone: 'white' });
const competencyCells = (competencies: { name_es: string; level: number }[]): ShareCell[] => competencies.map((c) => ({ value: String(c.level), label: c.name_es }));

export const AUDIENCES = { estudiante: 'student', empresa: 'company', universidad: 'university' } as const;
export type Audience = keyof typeof AUDIENCES;
export const isAudience = (value: unknown): value is Audience => typeof value === 'string' && Object.hasOwn(AUDIENCES, value);

export function homeImage(audience: Audience): ShareImage {
  const H = E.home[AUDIENCES[audience]];
  return { label: H.label, title: es.landing.roles[AUDIENCES[audience]].title, text: H.text, footer: E.start, cells: [{ label: H.center, tone: 'white' }, ...H.cells.map((label) => ({ label }))] };
}

export function credentialImage({ credential: c, holder }: PublicVerification): ShareImage {
  return {
    label: E.credential.label, title: holder.full_name, accent: c.challenge_title ?? es.skillpass.confidentialProject, footer: E.check,
    text: c.organization_name ? fmt(E.credential.by, { organization: c.organization_name }) : undefined,
    cells: [hoursCell(c.verified_hours), ...competencyCells(c.competencies)],
  };
}

export function certificateImage(certificate: NonNullable<PublicCertificate['certificate']>): ShareImage {
  const hours = Number(certificate.total_hours);
  const levels = new Map<string, { name_es: string; level: number }>();
  for (const c of certificate.credentials.flatMap((x) => x.competencies)) if ((levels.get(c.slug)?.level ?? 0) < c.level) levels.set(c.slug, c);
  return {
    label: es.certificate.title, title: certificate.student_name, text: [certificate.career, certificate.university].filter(Boolean).join(DOT), footer: E.check,
    cells: [hoursCell(hours), ...competencyCells([...levels.values()].sort((a, b) => b.level - a.level))],
  };
}

export function skillPassImage(data: PublicSkillPass): ShareImage {
  return {
    label: E.pass.label, title: data.profile.full_name, text: [data.profile.career, data.profile.university].filter(Boolean).join(DOT) || data.profile.headline, footer: E.see,
    cells: [...(Number(data.summary.verified_vath) > 0 ? [hoursCell(data.summary.verified_vath)] : []), ...competencyCells(data.competencies)],
  };
}

export function challengeImage(c: Extract<PublicChallenge, { closed: false }>): ShareImage {
  return {
    label: c.open ? E.challenge.label : E.challenge.soon, title: c.title, accent: fmt(E.challenge.by, { company: c.organization.name }), footer: E.challenge.footer,
    text: [plural(es.counts.weeks, c.duration_weeks), es.enums.modality[c.modality], es.enums.compensation[c.compensation_type]].join(DOT),
    cells: [{ value: formatHours('es', c.estimated_vath), label: E.challenge.hours, tone: 'white' }, ...c.competencies.map((k) => ({ label: k.name_es }))],
  };
}

export function joinImage(info: PublicJoinLink): ShareImage {
  return { label: E.join.label, title: fmt(E.join.title, { university: info.university.name }), text: E.join.text, footer: E.signUp, cells: homeImage('estudiante').cells };
}

/** The title, the text and the picture of a page when its link is shared. A page that sets none keeps the site's. */
export function shareMeta(locale: Locale, { title, description, image }: { title: string; description: string; image: string }): Pick<Metadata, 'openGraph' | 'twitter'> {
  return {
    openGraph: { title, description, type: 'website', siteName: 'SkillPass', locale: locale === 'es' ? 'es_MX' : 'en_US', images: [{ url: image, ...SHARE_SIZE, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export const homeImagePath = (audience: Audience = 'estudiante') => `/og/home/${audience}`;
/** `plural` with the hours written as the language does. */
export const hoursText = (locale: Locale, hours: number | string) => plural(dictionaries[locale].counts.hours, formatHours(locale, hours));
