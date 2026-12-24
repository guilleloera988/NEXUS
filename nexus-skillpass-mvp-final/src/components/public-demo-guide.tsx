import { Suspense } from 'react';
import { FlaskConical } from 'lucide-react';
import { personaForUser } from '@/lib/demo-personas';
import { GUIDE_SLOT } from '@/lib/guide';
import { getMe } from '@/lib/server/backend';
import { GuidedDemoLoader } from './shell/guided-demo-loader';

/** Keeps the evaluator walkthrough visible on public pages, under their header, while a demo session is active. */
export async function PublicDemoGuide() {
  const me = await getMe().catch(() => null);
  if (!me?.profile.is_demo) return null;
  return <Suspense><GuidedDemoLoader persona={personaForUser(me.profile.id)} className="top-16" /></Suspense>;
}

/** Said on top of every public page about somebody who does not exist; the button that brings the guide back goes in it. */
export function DemoNotice({ text }: { text: string }) {
  return (
    <aside aria-label="DEMO" className="bg-gold-400 text-sm font-semibold text-ink-950">
      <p className="mx-auto flex min-h-10 max-w-[80rem] flex-wrap items-center gap-x-2 px-5 sm:px-10"><FlaskConical className="size-4 shrink-0" aria-hidden /> <span className="min-w-0 flex-1 py-1.5">{text}</span> <span id={GUIDE_SLOT} className="no-print -mr-2" /></p>
    </aside>
  );
}
