import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, BadgeCheck, FileText, ShieldCheck, UserRoundSearch } from 'lucide-react';
import { CompetencyHive, type HiveCell } from '@/components/competency-hive';
import { credentialStory } from '@/components/credential-card';
import { InterviewBand } from '@/components/interview-band';
import { DemoNotice, PublicDemoGuide } from '@/components/public-demo-guide';
import { QrCode } from '@/components/qr-code';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { CopyButton, PrintButton } from '@/components/ui/interactive';
import { EmptyState } from '@/components/ui/primitives';
import { DOT, competencyName, formatDate, formatHours, formatPeriod } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { shareMeta } from '@/lib/server/share-image';
import { publicUrl } from '@/lib/server/urls';
import type { InterviewTarget, PublicSkillPass } from '@/lib/types';

const SLUG = /^[a-z0-9][a-z0-9-]{2,90}$/;

async function load(slug: string, demo: string | null) {
  if (!SLUG.test(slug)) return null;
  return publicRead<PublicSkillPass>('sp_public_skillpass', { slug }, demo);
}

export async function generateMetadata({ params, searchParams }: PageProps<'/skillpass/[slug]'>): Promise<Metadata> {
  const { t, locale } = await getMessages();
  const { slug } = await params;
  const { demo: param } = await searchParams;
  const demo = typeof param === 'string' && isUuid(param) ? param : null;
  const data = await load(slug, demo).catch(() => null);
  if (!data) return { title: t.publicPages.skillpassNotFound, robots: { index: false } };
  return {
    title: `${data.profile.full_name} · SkillPass`,
    description: [data.profile.headline, plural(t.counts.hours, data.summary.verified_vath), plural(t.counts.projects, data.summary.verified_projects)].filter(Boolean).join(' · '),
    robots: { index: !data.profile.is_demo, follow: false },
    ...shareMeta(locale, {
      title: fmt(t.sharePreview.pass.title, { name: data.profile.full_name }), image: `/og/skillpass/${slug}${demo ? `?demo=${demo}` : ''}`,
      description: fmt(t.sharePreview.pass.text, { hours: plural(t.counts.hoursVerified, formatHours(locale, data.summary.verified_vath)), projects: plural(t.counts.projects, data.summary.verified_projects) }),
    }),
  };
}

export default async function PublicSkillPassPage({ params, searchParams }: PageProps<'/skillpass/[slug]'>) {
  const { slug } = await params;
  const demoParam = (await searchParams).demo;
  const demo = typeof demoParam === 'string' && isUuid(demoParam) ? demoParam : null;
  if (!SLUG.test(slug)) notFound();
  const { t, locale } = await getMessages();
  const P = t.publicPages;
  const data = await load(slug, demo);
  const url = await publicUrl(`/skillpass/${slug}`, demo);
  const suffix = demo ? `?demo=${demo}` : '';

  if (!data) {
    return (
      <>
        <PublicHeader />
        <main id="main" className="mx-auto w-full max-w-2xl px-4 py-16 sm:py-24">
          <EmptyState page icon={<UserRoundSearch className="size-6" />} title={P.skillpassNotFound} text={P.skillpassNotFoundText} action={<Link href="/verify" className="btn-primary">{P.verifyTitle}</Link>} />
        </main>
        <PublicFooter />
      </>
    );
  }
  const p = data.profile;
  // They are asked for an interview through a credential of theirs (migration 20261225000004), if they take requests.
  const latest = data.credentials[0]?.code;
  const interview = latest ? await publicRead<InterviewTarget>('sp_public_interview', { code: latest }, demo).catch(() => null) : null;
  const cells = [...data.competencies].sort((a, b) => b.level - a.level).slice(0, 11).map((k): HiveCell => ({ key: k.slug, label: competencyName(locale, k), level: k.level, state: 'verified' }));
  const figures = [
    { value: formatHours(locale, data.summary.verified_vath), label: t.skillpass.verifiedHours },
    { value: data.summary.verified_projects, label: plural(t.nouns.projects, data.summary.verified_projects) },
    { value: data.summary.validators, label: plural(t.nouns.validators, data.summary.validators) },
  ];
  return (
    <>
      <PublicHeader />
      <PublicDemoGuide />
      <main id="main">
        {p.is_demo && <DemoNotice text={P.demoNotice} />}
        <section className="negra relative overflow-hidden bg-ink-950 text-white">
          <div className="panal absolute inset-0" aria-hidden />
          <div className="relative mx-auto grid max-w-[80rem] items-center gap-10 px-5 py-12 sm:px-10 md:py-16 lg:grid-cols-[minmax(0,1fr)_auto] print:grid-cols-[minmax(0,1fr)_auto] print:gap-6 print:py-7">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 text-[15px] font-semibold text-gold-400"><ShieldCheck className="size-5" aria-hidden /> {P.verifiedExperience}</p>
              <h1 className="mt-3 text-4xl font-extrabold leading-[1.05] text-white sm:text-6xl print:text-4xl">{p.full_name}</h1>
              {p.headline && <p className="mt-3 max-w-xl text-lg text-ink-200">{p.headline}</p>}
              <p className="mt-1 text-ink-300">{[p.career, p.university].filter(Boolean).join(DOT)}</p>
              <dl className="mt-9 grid grid-cols-3 gap-4 sm:flex sm:gap-10">
                {figures.map((f) => <div key={f.label} className="flex flex-col-reverse justify-end"><dt className="mt-1.5 max-w-[9rem] text-sm leading-snug text-ink-300 sm:text-[15px]">{f.label}</dt><dd className="figure gold-text text-5xl leading-none">{f.value}</dd></div>)}
              </dl>
            </div>
            {cells.length > 0 && (
              <div className="max-sm:mx-auto">
                <CompetencyHive cells={cells} label={P.verifiedCompetencies} levelLabel={t.rubric.level} dark />
                <p className="mt-5 max-w-sm text-sm text-ink-300">{P.scale}</p>
              </div>
            )}
          </div>
        </section>

        <div className="mx-auto grid max-w-[80rem] items-start gap-10 px-5 py-12 sm:px-10 print:block print:pb-0 print:pt-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
          <section aria-labelledby="projects">
            <h2 id="projects" className="text-2xl font-bold">{P.verifiedProjects}</h2>
            {data.credentials.length === 0 ? <p className="mt-3 text-ink-600">—</p> : (
              <ul className="mt-5 space-y-5">
                {data.credentials.map((c) => (
                  <li key={c.code} className="card p-5 sm:p-7">
                    <div className="flex items-start justify-between gap-5">
                      <div className="min-w-0">
                        <h3 className="text-xl font-bold leading-snug sm:text-2xl">{c.confidential ? t.skillpass.confidentialProject : c.challenge_title}</h3>
                        <p className="mt-1 text-ink-600">{[c.confidential ? '' : c.organization_name, c.start_date ? formatPeriod(locale, c.start_date, c.end_date) : ''].filter(Boolean).join(DOT)}</p>
                      </div>
                      <p className="shrink-0 text-right"><span className="figure block text-4xl leading-none">{formatHours(locale, c.verified_hours)}</span><span className="text-sm text-ink-600">{t.common.hours}</span></p>
                    </div>
                    <p className="mt-3 max-w-2xl text-ink-800">{credentialStory(c, t, locale)}</p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {c.competencies.map((k) => <li key={k.slug} className="inline-flex items-center gap-1.5 rounded-[4px] bg-ink-100 px-2.5 py-1 text-sm"><BadgeCheck className="size-4 text-gold-600" aria-hidden /><span className="font-semibold">{competencyName(locale, k)}</span> <span className="text-ink-600">{t.rubric.levels[k.level as 1 | 2 | 3 | 4 | 5]?.label ?? k.level}</span></li>)}
                    </ul>
                    <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <Link href={`/verify/${c.code}${suffix}`} className="trazo">{P.checkCredential}</Link>
                      <span className="font-mono text-[13px] text-ink-600">{c.code}</span>
                      {c.public_evidence.map((e) => (
                        <a key={e.id} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4 hover:text-ink-950" target="_blank" rel="noopener noreferrer nofollow" href={e.has_file ? `/api/public/evidence/${e.id}${suffix}` : e.url ?? '#'}><FileText className="size-4" aria-hidden /> {e.title}</a>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <aside className="space-y-8 print:mt-6 print:grid print:grid-cols-[minmax(0,1fr)_auto] print:gap-x-8 print:gap-y-5 print:space-y-0">
            {p.bio && (
              <section>
                <h2 className="text-lg font-bold">{P.aboutSelfDeclared}</h2>
                <p className="mt-2 whitespace-pre-line text-ink-800">{p.bio}</p>
              </section>
            )}
            <section>
              <h2 className="text-lg font-bold">{P.howVerified}</h2>
              <p className="mt-2 text-[15px] text-ink-700">{P.howVerifiedText}</p>
              <p className="mt-2 text-sm text-ink-600">{P.notOfficial}</p>
            </section>
            <section className="flex items-center gap-4 lg:flex-col lg:items-start print:col-start-2 print:row-span-3 print:row-start-1">
              <QrCode value={url} size={132} label={fmt(t.skillpass.qrAlt, { url })} className="ring-1 ring-ink-200" />
              <div className="no-print flex flex-col items-start gap-2">
                <CopyButton value={url} label={t.skillpass.copyLink} />
                <PrintButton label={t.skillpass.print} />
              </div>
            </section>
            <p className="text-sm text-ink-600">{fmt(P.member, { date: formatDate(locale, p.member_since) })}</p>
          </aside>
        </div>

        <section className="no-print border-t border-ink-200 bg-white">
          {latest && interview?.open ? (
            <InterviewBand name={p.full_name} code={latest} demo={demo} t={t} className="mx-auto max-w-[80rem] px-5 py-10 sm:px-10" />
          ) : <div className="mx-auto flex max-w-[80rem] flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-10">
            <div><h2 className="text-xl font-bold">{P.companyTitle}</h2><p className="mt-1 text-ink-600">{P.companyText}</p></div>
            <Link href="/?soy=empresa" className="btn-dark shrink-0">{P.companyAction} <ArrowRight className="size-4" aria-hidden /></Link>
          </div>}
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
