import type { Metadata } from 'next';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { SEED_COMPETENCIES, type PublicCompetency } from '@/lib/competency-catalog';
import { getMessages } from '@/lib/i18n/server';
import type { CompetencyCategory } from '@/lib/types';
import { publicRead } from '@/lib/server/backend';
import { credentialIssuer } from '@/lib/server/open-badges';
import { siteOrigin } from '@/lib/server/urls';

export const dynamic = 'force-dynamic';

const CATEGORIES: CompetencyCategory[] = ['technical', 'digital', 'business', 'human'];

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.framework.title, description: t.framework.intro };
}

/** The catalog from the database; the seed's catalog where the database does not offer it yet. */
async function catalog(): Promise<PublicCompetency[]> {
  const rows = await publicRead<PublicCompetency[]>('sp_public_competencies', {}).catch(() => null);
  return Array.isArray(rows) && rows.length > 0 ? rows : SEED_COMPETENCIES;
}

/**
 * The SkillPass competency framework: what each competency means and how it is verified. Open Badges link
 * here (Alignment.targetUrl = /competencies#<slug>), so every anchor is a competency slug.
 */
export default async function CompetencyFrameworkPage() {
  const { t, locale } = await getMessages();
  const F = t.framework;
  const competencies = await catalog();
  const issuer = credentialIssuer(await siteOrigin());
  const other = locale === 'es' ? 'en' : 'es';
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">{F.title}</h1>
        <p className="mt-3 max-w-3xl text-lg text-ink-700">{F.intro}</p>

        <section id="rubric" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-bold">{F.rubricTitle}</h2>
          <p className="mt-2 max-w-3xl text-ink-700">{F.rubricText}</p>
          <ol className="mt-6 grid gap-x-6 gap-y-6 sm:grid-cols-5">
            {([1, 2, 3, 4, 5] as const).map((n) => (
              <li key={n} id={`level-${n}`} className="flex gap-4 sm:block">
                <span aria-hidden className={`hex figure grid h-16 shrink-0 place-items-center text-2xl ${n >= 3 ? 'bg-gold-400' : 'bg-ink-200 text-ink-700'}`}>{n}</span>
                <div className="sm:mt-3"><p className="font-bold leading-snug"><span className="sr-only">{n}. </span>{t.rubric.levels[n].label}</p><p className="mt-1 text-[15px] text-ink-700">{t.rubric.levels[n].hint}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section id="vath" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-bold">{F.vathTitle}</h2>
          <p className="mt-2 max-w-3xl text-ink-700">{F.vathText}</p>
        </section>

        <section id="catalog" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-bold">{F.catalogTitle}</h2>
          {CATEGORIES.map((category) => {
            const items = competencies.filter((k) => k.category === category);
            if (items.length === 0) return null;
            return (
              <div key={category} className="mt-7 grid gap-3 border-t border-ink-200 pt-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
                <h3 className="text-lg font-bold">{t.enums.category[category]}</h3>
                <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  {items.map((k) => (
                    <li key={k.slug} id={k.slug} className="scroll-mt-24 border-l-2 border-transparent target:-ml-4 target:border-gold-400 target:pl-3.5">
                      <p className="font-bold text-ink-950">{locale === 'es' ? k.name_es : k.name_en} <span className="text-sm font-normal text-ink-500" lang={other}>{locale === 'es' ? k.name_en : k.name_es}</span></p>
                      <p className="mt-0.5 text-[15px] text-ink-700">{(locale === 'es' ? k.description_es : k.description_en) || '—'}</p>
                      {!k.is_active && <p className="mt-1 text-sm font-semibold text-ink-500">{F.inactive}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>

        {issuer && (
          <section id="open-badges" className="mt-14 scroll-mt-24 border-t border-ink-200 pt-6">
            <h2 className="text-lg font-bold">{F.openBadgesTitle}</h2>
            <p className="mt-2 max-w-3xl text-[15px] text-ink-700">{F.openBadgesText}</p>
            <p className="mt-2 break-all font-mono text-[13px]"><a className="link" href="/.well-known/did.json">{issuer.did}</a></p>
          </section>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
