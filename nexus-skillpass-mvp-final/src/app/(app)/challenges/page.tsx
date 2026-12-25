import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Plus, SearchX } from 'lucide-react';
import { ChallengeCardView } from '@/components/challenge-card';
import { FilterSelect, SearchFilters } from '@/components/ui/filters';
import { EmptyState, LinkTabs, PageHeader } from '@/components/ui/primitives';
import { CHALLENGE_STATUSES, INDUSTRIES, MODALITIES } from '@/lib/constants';
import { competencyName } from '@/lib/format';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { ChallengeCard, Lookups } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.challenges };
}

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export default async function ChallengesPage({ searchParams }: PageProps<'/challenges'>) {
  const me = await requireMe();
  const { t, locale } = await getMessages();
  const params = await searchParams;
  const role = me.profile.role;
  const student = role === 'student';
  const defaultScope = role === 'company' || role === 'supervisor' ? 'mine' : role === 'admin' ? 'all' : 'discover';
  const requested = one(params.scope);
  const allowed = student ? ['discover', 'participating'] : role === 'admin' ? ['all', 'discover'] : role === 'university' ? ['discover'] : ['mine', 'discover'];
  const scope = allowed.includes(requested) ? requested : defaultScope;
  const filters = {
    q: one(params.q).slice(0, 100), industry: one(params.industry), modality: one(params.modality),
    competency_id: /^[0-9a-f-]{36}$/i.test(one(params.competency_id)) ? one(params.competency_id) : '',
    status: (CHALLENGE_STATUSES as readonly string[]).includes(one(params.status)) ? one(params.status) : '',
  };
  const C = t.challenges;
  const list = await read<{ items: ChallengeCard[] }>('sp_challenges', { scope, ...filters });
  // For a student, the open ones first and, among them, the best match.
  const items = student && scope === 'discover'
    ? [...list.items].sort((a, b) => Number(b.status === 'recruiting') - Number(a.status === 'recruiting') || (b.match?.score ?? 0) - (a.match?.score ?? 0))
    : list.items;
  const { q, ...rest } = filters;
  const active = Object.values(rest).filter(Boolean).length;
  const hasFilters = Boolean(q) || active > 0;
  // A handful is read faster than it is filtered.
  const showFilters = scope !== 'participating' && (hasFilters || items.length > 6);
  const lookups = showFilters && (scope === 'discover') ? await read<Lookups>('sp_lookups') : null;
  const titles: Record<string, [string, string]> = {
    discover: [C.discoverTitle, student ? C.discoverSubtitle : C.publishedSubtitle],
    participating: [C.participatingTitle, C.participatingSubtitle],
    mine: [C.mineTitle, C.mineSubtitle],
    all: [t.dashboard.admin.sections.challenges, C.allSubtitle],
  };
  const canCreate = role === 'company';
  // An empty list without filters is not a failed search: say what the person can expect.
  const [emptyTitle, emptyText] = hasFilters ? [C.noResults, C.noResultsText]
    : scope === 'mine' ? [t.dashboard.company.emptyChallenges, canCreate ? t.dashboard.company.emptyChallengesText : undefined]
      : scope === 'participating' ? [t.dashboard.student.noChallenges, t.dashboard.student.noChallengesText]
        : [C.noneOpen, C.noneOpenText];

  return (
    <>
      <PageHeader title={titles[scope][0]} subtitle={titles[scope][1]}
        actions={canCreate ? <Link href="/challenges/new" transitionTypes={['navegar']} className="btn-primary"><Plus className="size-4" aria-hidden /> {C.create}</Link> : undefined} />
      {(role === 'company' || role === 'supervisor') && (
        <LinkTabs active={scope} label={t.nav.challenges} tabs={[{ key: 'mine', href: '/challenges?scope=mine', label: C.tabMine }, { key: 'discover', href: '/challenges?scope=discover', label: C.tabPublished }]} />
      )}
      {showFilters && (
        <SearchFilters t={t} q={q} placeholder={C.searchPlaceholder} hidden={{ scope }} active={active} clearHref={`/challenges?scope=${scope}`}>
          <FilterSelect id="f-industry" name="industry" label={C.industry} value={filters.industry} any={C.anyIndustry} options={INDUSTRIES.map((i) => ({ value: i, label: t.enums.industries[i] }))} />
          <FilterSelect id="f-modality" name="modality" label={C.modality} value={filters.modality} any={C.anyModality} options={MODALITIES.map((m) => ({ value: m, label: t.enums.modality[m] }))} />
          {lookups
            ? <FilterSelect id="f-comp" name="competency_id" label={C.competency} value={filters.competency_id} any={C.anyCompetency} options={lookups.competencies.map((c) => ({ value: c.id, label: competencyName(locale, c) }))} />
            : <FilterSelect id="f-status" name="status" label={C.statusFilter} value={filters.status} any={C.anyStatus} options={CHALLENGE_STATUSES.map((s) => ({ value: s, label: t.status.challenge[s] }))} />}
        </SearchFilters>
      )}

      {items.length === 0 ? (
        <EmptyState icon={<SearchX className="size-6" />} title={emptyTitle} text={emptyText}
          action={canCreate && !hasFilters ? <Link href="/challenges/new" className="btn-primary">{C.create}</Link>
            : scope === 'participating' ? <Link href="/challenges" className="btn-primary">{t.nav.discover}</Link> : undefined} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((c, i) => <li key={c.id} className="subir" style={{ '--n': Math.min(i, 6) } as CSSProperties}><ChallengeCardView c={c} t={t} locale={locale} student={student} own={scope === 'mine'} /></li>)}
        </ul>
      )}
    </>
  );
}
