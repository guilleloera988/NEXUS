import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Lightbulb } from 'lucide-react';
import { HelpHashOpener } from '@/components/help-client';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { SupportCard } from '@/components/support-card';
import { Badge } from '@/components/ui/primitives';
import { HELP_FAQ, HELP_ROLES, HELP_STEP_LINKS, isHelpRole, type HelpRole } from '@/lib/help';
import { getMessages } from '@/lib/i18n/server';
import { getMe } from '@/lib/server/backend';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.help.title, description: t.help.subtitle };
}

const summaryClass = 'flex cursor-pointer list-none items-start justify-between gap-3 [&::-webkit-details-marker]:hidden';

/** Help center (improvement B7): a guide per role (the visitor's first and open), frequent questions and support. */
export default async function HelpPage() {
  const { t } = await getMessages();
  const H = t.help;
  const me = await getMe().catch(() => null);
  const mine: HelpRole | null = me && isHelpRole(me.profile.role) ? me.profile.role : null;
  const roles: HelpRole[] = mine ? [mine, ...HELP_ROLES.filter((r) => r !== mine)] : [...HELP_ROLES];
  const faq = H.faq as Record<string, { q: string; a: string; cta?: string }>;

  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-8">
          <p className="kicker mb-2">SkillPass</p>
          <h1 className="text-3xl font-extrabold sm:text-4xl">{H.title}</h1>
          <p className="mt-2 max-w-2xl text-ink-600">{H.subtitle}</p>
          <nav aria-label={H.jumpTo} className="mt-5 flex flex-wrap gap-2">
            {roles.map((role) => <a key={role} href={`#${role}`} className="chip">{H.roles[role].title}</a>)}
            <a href="#faq" className="chip">{H.faqTitle}</a>
            <a href="#contact" className="chip">{H.footerSupport}</a>
          </nav>
        </header>

        <section aria-labelledby="guides-title">
          <h2 id="guides-title" className="text-xl font-extrabold">{H.guidesTitle}</h2>
          <p className="mt-1 text-sm text-ink-600">{H.guidesText}</p>
          <div className="mt-4 space-y-3">
            {roles.map((role) => {
              const R = H.roles[role];
              return (
                <details key={role} id={role} open={role === mine} className="card group scroll-mt-24">
                  <summary className={`${summaryClass} p-5`}>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-bold text-ink-950">{R.title}</span>
                        {role === mine && <Badge tone="gold">{H.yourGuide}</Badge>}
                      </span>
                      <span className="mt-1 block text-sm text-ink-600">{R.intro}</span>
                    </span>
                    <ChevronDown className="mt-1 size-5 shrink-0 text-ink-500 transition group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="grid gap-6 border-t border-ink-100 p-5 md:grid-cols-[1fr_17rem]">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold">{H.stepsTitle}</h3>
                      <ol className="mt-3 space-y-4">
                        {R.steps.map((step, i) => (
                          <li key={step.title} className="flex gap-3">
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-950 text-xs font-bold text-gold-300" aria-hidden>{i + 1}</span>
                            <div className="min-w-0">
                              <p className="font-semibold text-ink-900">{step.title}</p>
                              <p className="mt-0.5 text-sm text-ink-600">{step.text}</p>
                              <Link href={HELP_STEP_LINKS[role][i]} className="link mt-1 inline-flex items-center gap-1 text-sm">
                                {step.cta} <ArrowRight className="size-3.5" aria-hidden />
                              </Link>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                    <aside className="rounded-2xl bg-gold-50/60 p-4">
                      <h3 className="text-sm font-bold">{H.tipsTitle}</h3>
                      <ul className="mt-3 space-y-3 text-sm text-ink-700">
                        {R.tips.map((tip) => (
                          <li key={tip} className="flex gap-2"><Lightbulb className="mt-0.5 size-4 shrink-0 text-gold-600" aria-hidden />{tip}</li>
                        ))}
                      </ul>
                    </aside>
                  </div>
                </details>
              );
            })}
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="mt-12 scroll-mt-24">
          <h2 id="faq-title" className="text-xl font-extrabold">{H.faqTitle}</h2>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            {HELP_FAQ.map((group) => (
              <div key={group.section} id={group.section} className="min-w-0 scroll-mt-24">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-500">{H.faqSections[group.section]}</h3>
                <div className="mt-2 divide-y divide-ink-100 rounded-2xl border border-ink-200 bg-white">
                  {group.items.map(({ id, href }) => (
                    <details key={id} id={`faq-${id}`} className="group scroll-mt-24 p-4">
                      <summary className={`${summaryClass} font-semibold text-ink-900`}>
                        {faq[id].q}
                        <ChevronDown className="mt-0.5 size-4 shrink-0 text-ink-500 transition group-open:rotate-180" aria-hidden />
                      </summary>
                      <p className="mt-2 text-sm text-ink-600">{faq[id].a}</p>
                      {href && faq[id].cta && <Link href={href} className="link mt-2 inline-block text-sm">{faq[id].cta}</Link>}
                    </details>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="contact" aria-label={H.footerSupport} className="mt-12 scroll-mt-24">
          <SupportCard t={t} />
        </section>
      </main>
      <PublicFooter />
      <HelpHashOpener />
    </>
  );
}
