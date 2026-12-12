/*
 * The support channel (improvement B7, docs/DEPLOYMENT.md §11): one public mailbox AINDEV reads. Shown in the help
 * center, the app's menus, error pages, the e-mails the platform sends (also as their Reply-To) and the account
 * e-mail templates. Client-safe: no secrets.
 */
export const SUPPORT_EMAIL = 'soporte@aindev.com.mx';

/** A mailto: link to support with a subject and, optionally, a body (both encoded). */
export function supportMailto(subject: string, body?: string): string {
  const params = [`subject=${encodeURIComponent(subject)}`, ...(body ? [`body=${encodeURIComponent(body)}`] : [])];
  return `mailto:${SUPPORT_EMAIL}?${params.join('&')}`;
}
