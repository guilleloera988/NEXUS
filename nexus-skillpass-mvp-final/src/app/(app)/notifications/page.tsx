import type { Metadata } from 'next';
import { Bell, CheckCheck } from 'lucide-react';
import { markNotificationsRead } from '@/actions/profile';
import { EmailSettingsCard } from '@/components/email-settings';
import { NotificationLink } from '@/components/notification-link';
import { NotificationText } from '@/components/notification-text';
import { SubmitButton } from '@/components/ui/form';
import { Card, EmptyState, PageHeader } from '@/components/ui/primitives';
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
      <PageHeader title={t.notifications.title} subtitle={fmt(t.notifications.unread, { n: unread })}
        actions={unread > 0 ? <QuickForm action={markNotificationsRead} values={{}}><SubmitButton className="btn-outline"><CheckCheck className="size-4" aria-hidden /> {t.notifications.markAll}</SubmitButton></QuickForm> : undefined} />
      <Card bodyClassName="p-0">
        {items.length === 0 ? <div className="p-6"><EmptyState icon={<Bell className="size-6" />} title={t.notifications.empty} /></div> : (
          <ul className="divide-y divide-ink-100">
            {items.map((n) => (
              <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${n.read_at ? '' : 'bg-gold-50/50'}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? 'bg-ink-200' : 'bg-gold-500'}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  {n.link ? <NotificationLink id={n.id} href={n.link} unread={!n.read_at} className={`hover:underline ${n.read_at ? 'text-ink-700' : 'font-semibold text-ink-950'}`}><NotificationText item={n} t={t} /></NotificationLink> : <p><NotificationText item={n} t={t} /></p>}
                  <p className="text-xs text-ink-500" title={formatDateTime(locale, n.created_at)}>{formatRelative(locale, n.created_at)}</p>
                </div>
                {!n.read_at && (
                  <QuickForm action={markNotificationsRead} values={{ id: n.id }}><button type="submit" className="btn-ghost btn-sm" aria-label={t.notifications.markOne} title={t.notifications.markOne}><CheckCheck className="size-4" aria-hidden /></button></QuickForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {email && <EmailSettingsCard settings={email} />}
    </>
  );
}
