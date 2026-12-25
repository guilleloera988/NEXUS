import type { Metadata } from 'next';
import Link from 'next/link';
import { ViewTransition, type CSSProperties } from 'react';
import { ArrowRight, Check, ChevronDown, MessageCircle } from 'lucide-react';
import { HeroScene } from '@/components/landing-scenes';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { HexIcon } from '@/components/ui/primitives';
import { LANDING_FAQ } from '@/lib/help';
import { getMessages } from '@/lib/i18n/server';
import { salesContact } from '@/lib/server/env';
import { AUDIENCES, homeImagePath, isAudience, shareMeta, type Audience } from '@/lib/server/share-image';
import { supportMailto } from '@/lib/support';

const STUDY = 'https://blog.manpowergroup.com.mx/manpowergroup/talento-joven-y-empresas-m%C3%A9xico-2026';

export async function generateMetadata({ searchParams }: PageProps<'/'>): Promise<Metadata> {
  const { soy } = await searchParams;
  const { t, locale } = await getMessages();
  if (!isAudience(soy)) return { alternates: { canonical: '/' } };
  const R = t.landing.roles[AUDIENCES[soy]];
  return {
    title: `${R.tab} · SkillPass`, description: R.text, alternates: { canonical: '/' },
    ...shareMeta(locale, { title: `${R.title.replace(/\.$/, '')} · SkillPass`, description: R.text, image: homeImagePath(soy) }),
  };
}

export default async function Landing({ searchParams }: PageProps<'/'>) {
  const { soy } = await searchParams;
  const { t } = await getMessages();
  // Each visitor reads their own page: /?soy=empresa can be sent to a company as it is.
  const visitor: Audience = isAudience(soy) ? soy : 'estudiante';
  const role = AUDIENCES[visitor];
  const L = t.landing;
  const R = L.roles[role];
  const signup = `/signup?type=${role}`;
  const contact = salesContact();

  return (
    <>
      <PublicHeader progress />
      <main id="main">
        <section className="negra remate relative z-[1] bg-ink-950 pb-20 text-white sm:pb-28">
          <div className="panal absolute inset-0" aria-hidden />
          <div className="relative mx-auto max-w-[80rem] px-5 pt-8 sm:px-10 sm:pt-12">
            <nav aria-label={L.iAm} className="flex items-center gap-3 text-[15px]">
              <span className="text-ink-300">{L.iAm}</span>
              <ul className="flex gap-1 rounded-[4px] bg-ink-900 p-1">
                {(Object.keys(AUDIENCES) as Audience[]).map((v) => (
                  <li key={v}>
                    <Link href={v === 'estudiante' ? '/' : `/?soy=${v}`} scroll={false} transitionTypes={['navegar']} aria-current={v === visitor ? 'true' : undefined}
                      className={`flex min-h-10 items-center rounded-[3px] px-3 font-bold transition-colors sm:px-4 ${v === visitor ? 'bg-gold-400 text-ink-950' : 'text-ink-300 hover:text-white'}`}>
                      {L.roles[AUDIENCES[v]].tab}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <ViewTransition key={role} name="portada" share="suave" enter="suave" default="none">
              <div className="grid items-center gap-12 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
                <div>
                  <h1 className="revelar text-[2.625rem] font-extrabold leading-[1.02] text-white sm:text-6xl lg:text-[4.25rem]">{R.title}</h1>
                  <p className="mt-5 max-w-xl text-lg text-ink-300 sm:text-xl">{R.text}</p>
                  <div className="mt-8 flex flex-wrap gap-3">
                    <Link href={signup} className="btn-primary btn-lg max-sm:w-full">{R.cta} <ArrowRight className="size-5" aria-hidden /></Link>
                    <Link href="/demo" className="btn-outline btn-linea btn-lg max-sm:w-full">{L.ctaSecondary}</Link>
                  </div>
                </div>
                <HeroScene role={role} t={t} />
              </div>
            </ViewTransition>
          </div>
        </section>

        <section id="como-funciona" className="bajo-remate relative isolate scroll-mt-16 bg-white">
          <div className="panal-claro absolute inset-0 -z-10" aria-hidden />
          <div className="mx-auto max-w-[80rem] px-5 py-16 sm:px-10 sm:py-24">
            <h2 className="revelar-al-ver max-w-2xl text-3xl font-extrabold leading-tight sm:text-5xl">{R.stepsTitle}</h2>
            <ol className="mt-10 grid lg:mt-14 lg:grid-cols-4 lg:gap-6">
              {R.steps.map((step, i) => (
                <li key={step.title} className="al-ver relative flex gap-5 pb-9 last:pb-0 lg:flex-col lg:pb-0" style={{ '--n': i } as CSSProperties}>
                  {i < R.steps.length - 1 && <span aria-hidden className="absolute left-[1.4rem] top-14 h-[calc(100%-3.5rem)] w-0.5 bg-gold-400 lg:left-14 lg:top-6.5 lg:h-0.5 lg:w-[calc(100%-2.5rem)]" />}
                  <HexIcon className="relative h-13 font-display text-lg font-bold">{i + 1}</HexIcon>
                  <div>
                    <h3 className="text-xl font-bold leading-snug">{step.title}</h3>
                    <p className="mt-1.5 text-ink-600">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="corte remate relative bg-gold-400 text-ink-950">
          <div className="mx-auto max-w-[80rem] px-5 pb-28 pt-24 sm:px-10 sm:pb-36 sm:pt-32">
            <h2 className="max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">{L.gap.title}</h2>
            <dl className="mt-10 grid gap-8 sm:mt-14 sm:grid-cols-2 sm:gap-12">
              {[L.gap.young, L.gap.companies].map((x) => (
                <div key={x.figure} className="al-ver flex flex-col border-t-2 border-ink-950 pt-5">
                  <dt className="order-2 mt-3 max-w-md text-lg">{x.text}</dt>
                  <dd className="figure text-7xl leading-none sm:text-8xl">{x.figure}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-10 max-w-2xl font-display text-xl font-bold leading-snug sm:mt-14 sm:text-2xl">{L.gap.bridge}</p>
            <p className="mt-6 text-sm"><a href={STUDY} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{L.gap.source}</a></p>
          </div>
        </section>

        <section className="negra corte relative bg-ink-950 text-white">
          <div className="panal absolute inset-0" aria-hidden />
          <div className="relative mx-auto grid max-w-[80rem] items-center gap-12 px-5 pb-20 pt-28 sm:px-10 sm:pb-28 sm:pt-36 lg:grid-cols-2">
            <div>
              <h2 className="revelar-al-ver text-3xl font-extrabold leading-tight text-white sm:text-5xl">{L.proof.title}</h2>
              <p className="mt-4 text-lg text-ink-300">{L.proof.text}</p>
              <ul className="mt-6 space-y-3.5 text-lg">
                {L.proof.items.map((item) => (
                  <li key={item} className="flex items-center gap-3.5"><HexIcon tone="gold" className="h-7"><Check className="size-3.5" strokeWidth={3.5} /></HexIcon>{item}</li>
                ))}
              </ul>
              <p className="mt-7 max-w-lg text-[15px] text-ink-300">{L.proof.standard}</p>
            </div>
            <form action="/verify" method="get" className="rounded-[10px] bg-white p-6 text-ink-950 sm:p-9">
              <label htmlFor="codigo" className="block text-balance font-display text-2xl font-bold leading-snug">{L.proof.check}</label>
              <input id="codigo" name="code" required placeholder="SKP-2026-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} className="input mt-5 min-h-13 font-mono text-lg uppercase" />
              <button type="submit" className="btn-dark btn-lg mt-3 w-full">{L.proof.checkCta}</button>
            </form>
          </div>
        </section>

        <section aria-labelledby="faq-title" className="bg-white">
          <div className="mx-auto grid max-w-[80rem] gap-8 px-5 py-16 sm:px-10 sm:py-24 lg:grid-cols-[0.7fr_1.3fr]">
            <div>
              <h2 id="faq-title" className="text-3xl font-extrabold leading-tight sm:text-4xl">{L.faqTitle}</h2>
              <Link href="/help#faq" className="trazo mt-4">{L.faqMore}</Link>
            </div>
            <div className="divide-y divide-ink-200 border-y border-ink-200">
              {LANDING_FAQ[role].map((id) => {
                const item = t.help.faq[id];
                return (
                  <details key={id} className="group">
                    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-bold text-ink-950 [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <ChevronDown className="size-5 shrink-0 text-gold-600 transition group-open:rotate-180" aria-hidden />
                    </summary>
                    <p className="max-w-2xl pb-5 text-ink-700">{item.a}</p>
                  </details>
                );
              })}
            </div>
          </div>
        </section>

        <section className="bg-gold-400 text-ink-950">
          <div className="mx-auto flex max-w-[80rem] flex-col gap-7 px-5 py-14 sm:px-10 lg:flex-row lg:items-center lg:justify-between lg:py-16">
            <div>
              <h2 className="max-w-2xl text-3xl font-extrabold leading-tight sm:text-4xl">{R.finalTitle}</h2>
              {'talk' in R && <p className="mt-3 max-w-xl text-lg">{R.talk.text}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href={signup} className="btn-dark btn-lg [--barrido:var(--color-white)] max-sm:w-full">{R.cta} <ArrowRight className="size-5" aria-hidden /></Link>
              {'talk' in R
                // Institutions buy after talking to somebody: they get a person, not only a form.
                ? <a href={contact ?? supportMailto(R.talk.subject, R.talk.body)} {...(contact ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="btn-outline btn-lg border-ink-950 bg-transparent [--barrido:var(--color-gold-200)] max-sm:w-full"><MessageCircle className="size-5" aria-hidden /> {R.talk.cta}</a>
                : <Link href="/demo" className="btn-outline btn-lg border-ink-950 bg-transparent [--barrido:var(--color-gold-200)] max-sm:w-full">{L.ctaSecondary}</Link>}
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
