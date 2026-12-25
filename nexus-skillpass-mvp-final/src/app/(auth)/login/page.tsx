import type { Metadata } from 'next';
import { captchaSiteKey, supabaseConfig } from '@/lib/server/env';
import { getMessages } from '@/lib/i18n/server';
import { LoginForm } from '../auth-forms';
import { safeNextPath } from '@/lib/safety';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.signIn };
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === 'string' ? params.next : null);
  return <LoginForm next={next} configured={Boolean(supabaseConfig())} captchaSiteKey={captchaSiteKey()} linkInvalid={params.notice === 'link_invalid'} accountDeleted={params.notice === 'account_deleted'} />;
}
