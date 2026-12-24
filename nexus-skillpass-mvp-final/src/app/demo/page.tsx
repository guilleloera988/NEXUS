import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { Alert } from '@/components/ui/primitives';
import { DEMO_IDS, DEMO_PERSONA_KEYS } from '@/lib/demo-personas';
import { getMessages } from '@/lib/i18n/server';
import { demoMode, publicDemoUrl } from '@/lib/server/env';
import { PersonaCard, StartGuided } from './demo-enter';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.demo.guided.title, description: t.demo.subtitle };
}

export default async function DemoPage() {
  const { t } = await getMessages();
  const mode = demoMode();
  // Production keeps fictional data out of its database: /demo goes straight to the public demo site.
  const elsewhere = mode === 'off' ? publicDemoUrl() : null;
  if (elsewhere) redirect(`${elsewhere}/demo`);
  return (
    <>
      <PublicHeader />
      <main id="main">
        <section className="negra relative overflow-hidden bg-ink-950 text-white">
          <div className="panal absolute inset-0" aria-hidden />
          <div className="relative mx-auto max-w-[80rem] px-5 py-14 sm:px-10 sm:py-20">
            <h1 className="revelar max-w-3xl text-[2.5rem] font-extrabold leading-[1.03] text-white sm:text-6xl">{t.demo.title}</h1>
            <p className="mt-4 max-w-2xl text-lg text-ink-200">{t.demo.subtitle}</p>
            {mode !== 'off' && <div className="mt-8"><StartGuided /></div>}
          </div>
        </section>

        <section className="mx-auto max-w-[80rem] px-5 py-12 sm:px-10 sm:py-16">
          {mode === 'off' ? <Alert tone="gold" title={t.demo.disabled}>{t.demo.disabledText}</Alert> : (
            <>
              <h2 className="text-2xl font-bold">{t.demo.orPick}</h2>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {DEMO_PERSONA_KEYS.filter((persona) => persona !== 'admin').map((persona) => <li key={persona}><PersonaCard persona={persona} /></li>)}
              </ul>
              <div className="mt-8 flex flex-wrap items-baseline gap-x-8 gap-y-2 text-[15px] text-ink-700">
                <span>{t.demo.alsoAs} <PersonaCard persona="admin" quiet /></span>
                {mode === 'supabase' && (
                  <span>{t.demo.publicExamples}: <Link className="link" href={`/skillpass/${DEMO_IDS.studentSlug}`}>{t.demo.exampleSkillpass}</Link>&nbsp;· <Link className="link" href={`/verify/${DEMO_IDS.seededCredential}`}>{t.demo.exampleCredential}</Link></span>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
