'use client';

import Link from 'next/link';
import { startTransition, type ReactNode } from 'react';
import { markNotificationsRead } from '@/actions/profile';
import { IDLE } from '@/lib/action-state';

/** Opens what a notice is about and marks it as read, so the counter goes down (and it is not e-mailed any more). */
export function NotificationLink({ id, href, unread, className, children }: {
  id: string; href: string; unread: boolean; className?: string; children: ReactNode;
}) {
  const markRead = () => {
    if (!unread) return;
    const data = new FormData();
    data.set('id', id);
    // The visit does not wait for it, and a failure only means the notice stays unread.
    startTransition(async () => { await markNotificationsRead(IDLE, data).catch(() => undefined); });
  };
  return <Link href={href} onClick={markRead} className={className}>{children}</Link>;
}
