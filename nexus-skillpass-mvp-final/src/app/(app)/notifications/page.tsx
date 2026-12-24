import type { Metadata } from 'next';
import { Bell, CheckCheck } from 'lucide-react';
import { markNotificationsRead } from '@/actions/profile';
import { EmailSettingsCard } from '@/components/email-settings';
import { NotificationLink } from '@/components/notification-link';
import { NotificationText } from '@/components/notification-text';
import { SubmitButton } from '@/components/ui/form';
import { EmptyState, PageHeader } from '@/components/ui/primitives';
import { QuickForm } from '@/components/ui/quick-form';
import { formatDateTime, formatRelative } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { emailSettings } from '@/lib/server/email';
import type { NotificationItem } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.notifications.title };
}

export default async function NotificationsPage() {
  await requireMe();
  const { t, locale } = await getMessages();
  const [{ items }, email] = await Promise.all([read<{ items: NotificationItem[] }>('sp_notifications', { limit: 100 }), emailSettings()]);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader title={t.notifications.title} subtitle={unread > 0 ? fmt(t.notifications.unread, { n: unread }) : t.notifications.allRead}
        actions={unread > 0 ? <QuickForm action={markNotificationsRead} values={{}}><SubmitButton className="btn-outline"><CheckCheck className="size-4" aria-hidden /> {t.notifications.markAll}</SubmitButton></QuickForm> : undefined} />
      {items.length === 0 ? <EmptyState icon={<Bell className="size-6" />} title={t.notifications.empty} text={t.notifications.emptyText} /> : (
        <ul className="card divide-y divide-ink-200">
          {items.map((n) => (
            <li key={n.id} className={`flex items-center gap-4 border-l-4 px-4 py-3.5 sm:px-5 ${n.read_at ? 'border-l-transparent' : 'border-l-gold-400'}`}>
              <div className="min-w-0 flex-1">
                {n.link ? <NotificationLink id={n.id} href={n.link} unread={!n.read_at} className={`leading-snug hover:underline ${n.read_at ? 'text-ink-700' : 'font-semibold text-ink-950'}`}><NotificationText item={n} t={t} /></NotificationLink> : <p className={`leading-snug ${n.read_at ? 'text-ink-700' : 'font-semibold text-ink-950'}`}><NotificationText item={n} t={t} /></p>}
                <p className="mt-0.5 text-sm text-ink-500" title={formatDateTime(locale, n.created_at)}>{formatRelative(locale, n.created_at)}</p>
              </div>
              {!n.read_at && (
                <QuickForm action={markNotificationsRead} values={{ id: n.id }}><button type="submit" className="btn-ghost btn-sm size-11 px-0" aria-label={t.notifications.markOne} title={t.notifications.markOne}><CheckCheck className="size-4.5" aria-hidden /></button></QuickForm>
              )}
            </li>
          ))}
        </ul>
      )}
      {email && <EmailSettingsCard settings={email} />}
    </>
  );
}
