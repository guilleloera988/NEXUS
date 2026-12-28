import { DOT, formatHours } from '@/lib/format';
import { dictionaries, fmt, plural, type Locale } from '@/lib/i18n';
import { matchReason } from '@/lib/match';
import { safeNextPath } from '@/lib/safety';
import { SUPPORT_EMAIL } from '@/lib/support';

/*
 * E-mail notices (migration 20261114000001). One message per recipient with what is new for them, in their
 * language, as HTML and plain text. Everything that comes from the database is escaped: names, titles and
 * organization names are written by users.
 */
export interface EmailItem { id: string; kind: string; params: Record<string, unknown>; link: string; created_at: string }
export interface EmailBatch { batch_id: string; to: string; name: string | null; locale: Locale; items: EmailItem[] }
export interface RenderedEmail { subject: string; html: string; text: string }

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/** The same sentence the platform shows for a notice (see components/notification-text.tsx), plus invitations. */
export function noticeText(locale: Locale, item: Pick<EmailItem, 'kind' | 'params'>): string {
  const t = dictionaries[locale];
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(item.params ?? {})) {
    if (typeof value === 'string' || typeof value === 'number') params[key] = typeof value === 'string' ? oneLine(value).slice(0, 200) : value;
  }
  if (item.kind === 'invitation') {
    const role = (t.email.roles as Record<string, string>)[String(params.member_role)] ?? t.email.roles.staff;
    const organization = params.organization ?? 'SkillPass';
    return params.invited_by
      ? fmt(t.email.invitation, { inviter: params.invited_by, organization, role })
      : fmt(t.email.invitationAnonymous, { organization, role });
  }
  if (typeof params.role === 'string') params.role = (t.enums.memberRole as Record<string, string>)[params.role] ?? params.role;
  if (typeof params.outcome === 'string') params.outcome = (t.notifications.outcomes as Record<string, string>)[params.outcome] ?? params.outcome;
  if (typeof params.status === 'string') {
    params.status = (t.status.challenge as Record<string, string>)[params.status] ?? (t.status.organization as Record<string, string>)[params.status] ?? params.status;
  }
  const kinds = t.notifications.kinds as Record<string, string>;
  // A placeholder the notice did not carry reads better as nothing than as "{student}".
  return oneLine(fmt(kinds[item.kind] ?? kinds.fallback, params).replace(/\{\w+\}/g, '…'));
}

/** A challenge that suits the person: how long it is, where and with what pay, and why it suits them (params of sp_on_challenge_open). */
export function matchText(locale: Locale, { params }: Pick<EmailItem, 'params'>) {
  const t = dictionaries[locale];
  const n = (key: string) => (typeof params[key] === 'number' && Number.isFinite(params[key]) ? (params[key] as number) : 0);
  const word = (words: Record<string, string>, key: string) => (typeof params[key] === 'string' && Object.hasOwn(words, params[key]) ? words[params[key]] : '');
  return {
    name: oneLine(fmt(t.email.match.line, { challenge: String(params.challenge ?? '…').slice(0, 200), organization: String(params.organization ?? '…').slice(0, 200) })),
    facts: [n('weeks') > 0 && plural(t.counts.weeks, n('weeks')), n('hours') > 0 && `${formatHours(locale, n('hours'))} h`, word(t.enums.modality, 'modality'), word(t.enums.compensation, 'compensation')].filter(Boolean).join(DOT),
    why: n('asked') > 0 && n('have') > 0 ? matchReason(t, n('have'), n('asked')) : '',
  };
}

/*
 * The metal of the site is only in the line under the name: in dark mode some mail apps lighten the letters but not a
 * gradient, and the button would become unreadable. supabase/templates/ share this frame.
 */
/** `privacy`: whether the deployment publishes its privacy notice (the footer then links to it). */
export function renderEmail(batch: EmailBatch, origin: string, { privacy = false }: { privacy?: boolean } = {}): RenderedEmail {
  const locale: Locale = batch.locale === 'en' ? 'en' : 'es';
  const t = dictionaries[locale];
  const E = t.email;
  const base = origin.replace(/\/+$/, '');
  const url = (link: string, fallback: string) => `${base}${safeNextPath(link, fallback)}`;
  const items = batch.items.slice(0, 20);
  // Only challenges that suit them: the message is about choosing one, and says how to stop these.
  const matches = items.length > 0 && items.every((item) => item.kind === 'challenge_match') ? items.map((item) => matchText(locale, item)) : null;
  const M = E.match;
  const lines = items.map((item) => noticeText(locale, item));
  const invitation = items.length === 1 && items[0].kind === 'invitation' ? items[0] : null;
  const organization = invitation ? oneLine(String(invitation.params.organization ?? 'SkillPass')).slice(0, 160) : '';

  const subject = (invitation ? fmt(E.invitationSubject, { organization })
    : items.length === 1 ? lines[0].replace(/\.$/, '') : fmt(matches ? M.subjectMany : E.subjectMany, { n: items.length })).slice(0, 150);
  const greeting = batch.name ? fmt(E.greeting, { name: oneLine(batch.name).split(' ')[0].slice(0, 60) }) : E.greetingAnonymous;
  const button = invitation ? { label: E.invitationOpen, href: url(invitation.link, '/signup') }
    : items.length === 1 ? { label: matches ? M.open : E.open, href: url(items[0].link, matches ? '/challenges' : '/notifications') }
      : matches ? { label: M.openAll, href: url('/challenges', '/challenges') } : { label: E.openAll, href: url('/notifications', '/notifications') };
  const footer = invitation ? fmt(E.footerInvitation, { organization }) : matches ? (items.length === 1 ? M.footer : M.footerMany) : E.footer;
  const body = invitation ? [lines[0], E.invitationHow] : items.length === 1 ? [lines[0], ...(matches ? [matches[0].facts, matches[0].why].filter(Boolean) : [])] : [matches ? M.introMany : E.introMany];
  // Each challenge leads to its own page; the other notices, to all of them.
  const list = invitation || items.length === 1 ? []
    : lines.map((line, i) => (matches ? { line: matches[i].name, more: matches[i].facts, href: url(items[i].link, '/challenges') } : { line, more: '', href: '' }));

  const stopUrl = matches ? `${base}/my-skillpass?tab=privacy` : null;
  const privacyUrl = privacy ? `${base}/legal/privacy` : null;
  // Replies go to support too (Reply-To, lib/server/email.ts).
  const support = fmt(E.support, { email: SUPPORT_EMAIL });
  const [supportBefore, supportAfter = ''] = E.support.split('{email}');

  const text = [greeting, '', ...body, ...list.map((x) => `- ${[x.line, x.more].filter(Boolean).join(': ')}${x.href ? `\n  ${x.href}` : ''}`), '', `${button.label}: ${button.href}`, '', support, '', '--', t.brand.full, footer,
    ...(stopUrl ? [`${M.stop}: ${stopUrl}`] : []), ...(privacyUrl ? [`${E.privacy}: ${privacyUrl}`] : [])].join('\n');
  const html = `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f9f8f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14130c;">
<div style="max-width:560px;margin:0 auto;padding:24px 16px;">
  <div style="background:#070704;border-radius:8px 8px 0 0;padding:18px 24px;">
    <p style="margin:0;font-size:20px;line-height:1;font-weight:800;letter-spacing:.06em;color:#ffffff;">SKILL<span style="color:#e3c84f;">PASS</span></p>
    <p style="margin:6px 0 0;font-size:10px;line-height:1;font-weight:600;letter-spacing:.22em;color:#cbc6b6;">BY AINDEV NEXUS</p>
  </div>
  <div style="height:4px;font-size:0;line-height:4px;background:#e3c84f;background-image:linear-gradient(90deg,#8f5f0c,#d9b03a 14%,#f6e99c 34%,#e3c84f 52%,#cda334 68%,#f3de78 86%,#a67514);">&nbsp;</div>
  <div style="background:#ffffff;border:1px solid #e5e1d5;border-top:0;border-radius:0 0 8px 8px;padding:28px 24px;">
    <p style="margin:0 0 12px;font-size:16px;">${escapeHtml(greeting)}</p>
    ${body.map((line) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;">${escapeHtml(line)}</p>`).join('\n    ')}
    ${list.length ? `<ul style="margin:0 0 12px;padding-left:20px;font-size:16px;line-height:1.5;">${list.map((x) => (x.href
      ? `<li style="margin:0 0 10px;"><a href="${escapeHtml(x.href)}" style="color:#14130c;font-weight:700;">${escapeHtml(x.line)}</a>${x.more ? `<br>${escapeHtml(x.more)}` : ''}</li>`
      : `<li style="margin:0 0 6px;">${escapeHtml(x.line)}</li>`)).join('')}</ul>` : ''}
    <p style="margin:20px 0 4px;"><a href="${escapeHtml(button.href)}" style="display:inline-block;background:#e3c84f;border:1px solid #b98a22;border-bottom-width:2px;color:#070704;font-weight:700;font-size:15px;text-decoration:none;padding:12px 20px;border-radius:4px;">${escapeHtml(button.label)}</a></p>
  </div>
  <p style="margin:16px 4px 0;font-size:13px;line-height:1.5;color:#4d4839;">${escapeHtml(supportBefore)}<a href="mailto:${SUPPORT_EMAIL}" style="color:#4d4839;">${SUPPORT_EMAIL}</a>${escapeHtml(supportAfter)}</p>
  <p style="margin:12px 4px 0;font-size:12px;line-height:1.5;color:#625c4b;">${escapeHtml(footer)}${stopUrl ? ` <a href="${escapeHtml(stopUrl)}" style="color:#625c4b;">${escapeHtml(M.stop)}</a>.` : ''}${privacyUrl ? ` <a href="${escapeHtml(privacyUrl)}" style="color:#625c4b;">${escapeHtml(E.privacy)}</a>` : ''}</p>
</div>
</body></html>`;
  return { subject, html, text };
}
