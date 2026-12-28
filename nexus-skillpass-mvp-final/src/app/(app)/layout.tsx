import { Suspense } from 'react';
import { AppShell, ShellPlaceholder } from '@/components/shell/app-shell';
import { legalEntity } from '@/lib/legal/config';
import { requireMe } from '@/lib/server/access';
import Loading from './loading';

export const dynamic = 'force-dynamic';

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  // Sign-in, onboarding, legal texts and second factor; every page under (app) runs the same checks itself.
  const me = await requireMe();
  return (
    <Suspense fallback={<ShellPlaceholder><Loading /></ShellPlaceholder>}>
      <AppShell me={me} legal={Boolean(legalEntity())}>{children}</AppShell>
    </Suspense>
  );
}
