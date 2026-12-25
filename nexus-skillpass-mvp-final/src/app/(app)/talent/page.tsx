import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ArrowRight, BadgeCheck, Lock, MessagesSquare, Users } from 'lucide-react';
import { FilterSelect, SearchFilters } from '@/components/ui/filters';
import { Avatar, Badge, EmptyState, PageHeader } from '@/components/ui/primitives';
import { AVAILABILITY } from '@/lib/constants';
import { DOT, competencyName, formatHours } from '@/lib/format';
import { plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { Competency, Lookups } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.talent.title };
}

interface TalentItem {
  id: string; full_name: string; headline: string; career: string; semester: number | null; availability: string; hours_per_week: number | null; is_demo: boolean;
  university: string | null; verified_vath: number; credentials: number;
  verified_competencies: { id: string; slug: string; name_es: string; name_en: string; level: number }[]; declared_skills: Competency[];
}

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export default async function TalentPage({ searchParams }: PageProps<'/talent'>) {
  const me = await requireMe();
  const { t, locale } = await getMessages();
  const T = t.talent;
  const sp = await searchParams;
  const filters = {
    q: one(sp.q).slice(0, 100), competency_id: /^[0-9a-f-]{36}$/i.test(one(sp.competency_id)) ? one(sp.competency_id) : '',
    verified_only: one(sp.verified_only) === 'on', min_vath: /^\d{1,4}$/.test(one(sp.min_vath)) ? one(sp.min_vath) : '',
    career: one(sp.career).slice(0, 80), university_id: /^[0-9a-f-]{36}$/i.test(one(sp.university_id)) ? one(sp.university_id) : '',
    availability: (AVAILABILITY as readonly string[]).includes(one(sp.availability)) ? one(sp.availability) : '', sort: one(sp.sort) === 'vath' ? 'vath' : 'name',
  };
  const active = [filters.competency_id, filters.verified_only, filters.min_vath, filters.career, filters.university_id, filters.availability, filters.sort === 'vath'].filter(Boolean).length;
  const [result, lookups] = await Promise.all([read<{ allowed: boolean; items: TalentItem[] }>('sp_talent', filters), read<Lookups>('sp_lookups')]);

  return (
    <>
      <PageHeader title={T.title} subtitle={T.subtitle} actions={me.profile.role === 'company' ? <Link href="/interviews" transitionTypes={['navegar']} className="btn-outline"><MessagesSquare className="size-4" aria-hidden /> {t.interview.list.title}</Link> : undefined} />
      {!result.allowed ? <EmptyState icon={<Lock className="size-6" />} title={T.notAllowed} /> : (
        <>
          <SearchFilters t={t} q={filters.q} placeholder={T.search} active={active} clearHref="/talent">
            <FilterSelect id="t-comp" name="competency_id" label={t.challenges.competency} value={filters.competency_id} any={t.challenges.anyCompetency} options={lookups.competencies.map((c) => ({ value: c.id, label: competencyName(locale, c) }))} />
            <FilterSelect id="t-uni" name="university_id" label={T.university} value={filters.university_id} any={T.anyUniversity} options={lookups.universities.map((u) => ({ value: u.id, label: u.name }))} />
            <div><label htmlFor="t-career" className="label">{T.career}</label><input id="t-career" name="career" defaultValue={filters.career} className="input" /></div>
            <FilterSelect id="t-av" name="availability" label={T.availability} value={filters.availability} any={T.anyAvailability} options={AVAILABILITY.map((a) => ({ value: a, label: t.enums.availability[a] }))} />
            <div><label htmlFor="t-min" className="label">{T.minVath}</label><input id="t-min" name="min_vath" type="number" min={0} max={9999} defaultValue={filters.min_vath} className="input" /></div>
            <div><label htmlFor="t-sort" className="label">{T.sort}</label>
              <select id="t-sort" name="sort" defaultValue={filters.sort} className="select"><option value="name">{T.sortName}</option><option value="vath">{T.sortVath}</option></select></div>
            <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold"><input type="checkbox" name="verified_only" defaultChecked={filters.verified_only} className="checkbox" /> {T.verifiedOnly}</label>
          </SearchFilters>
          {result.items.length === 0 ? <EmptyState icon={<Users className="size-6" />} title={T.empty} /> : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {result.items.map((s, i) => {
                const proven = [...s.verified_competencies].sort((a, b) => b.level - a.level);
                const names = proven.length > 0 ? proven.map((c) => competencyName(locale, c)) : s.declared_skills.map((c) => competencyName(locale, c));
                return (
                  <li key={s.id} className="card group subir relative flex flex-col p-5 transition hover:border-gold-500 hover:shadow-[var(--shadow-lift)]" style={{ '--n': Math.min(i, 6) } as CSSProperties}>
                    <div className="flex items-start gap-3.5">
                      <Avatar name={s.full_name} tone={s.verified_vath > 0 ? 'gold' : 'dark'} />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-[1.1875rem] font-bold leading-snug"><Link href={`/talent/${s.id}`} transitionTypes={['navegar']} className="after:absolute after:inset-0 after:rounded-[var(--radius-card)]">{s.full_name}</Link></h2>
                        <p className="text-sm text-ink-600">{[s.career, s.university].filter(Boolean).join(DOT)}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-[15px] leading-snug text-ink-800">
                      {names.slice(0, 3).join(DOT)}{names.length > 3 && <span className="text-ink-500">&nbsp;· +{names.length - 3}</span>}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-600">
                      {proven.length > 0 ? <><BadgeCheck className="size-4 shrink-0 text-gold-600" aria-hidden /> {T.provenBy}</> : T.declaredOnly}
                    </p>
                    <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {s.verified_vath > 0 && <Badge tone="dark">{plural(t.counts.hours, formatHours(locale, s.verified_vath))}</Badge>}
                        <Badge>{t.enums.availability[s.availability as keyof typeof t.enums.availability]}{s.hours_per_week ? `\u00a0· ${s.hours_per_week} h/${t.common.weeksShort}` : ''}</Badge>
                      </span>
                      <ArrowRight className="size-5 shrink-0 text-ink-400 transition group-hover:translate-x-1 group-hover:text-gold-600" aria-hidden />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-6 text-sm text-ink-600">{T.rankingNote}</p>
        </>
      )}
    </>
  );
}
