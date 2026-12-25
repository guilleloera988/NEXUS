import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BadgeCheck, MessagesSquare, Send } from 'lucide-react';
import { CompetencyHive, type HiveCell } from '@/components/competency-hive';
import { credentialStory } from '@/components/credential-card';
import { InterviewDialog } from '@/components/interview';
import { InviteToChallengeForm } from '@/components/profile-client';
import { Dialog } from '@/components/ui/interactive';
import { Badge, StatusBadge } from '@/components/ui/primitives';
import { DOT, competencyName, formatDate, formatHours } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { Competency, InterviewTarget, PublicCredential } from '@/lib/types';

interface Talent {
  profile: { id: string; full_name: string; headline: string; bio: string; career: string; semester: number | null; location: string; interests: string[]; availability: string; hours_per_week: number | null; slug: string; skillpass_public: boolean; is_demo: boolean; university: string | null };
  declared_skills: Competency[];
  credentials: PublicCredential[];
  assignments: { challenge_id: string; title: string; status: string; organization_name: string }[];
  can_invite: boolean;
  invitable_challenges: { id: string; title: string }[];
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.talent.profileTitle };
}

export default async function TalentProfilePage({ params }: PageProps<'/talent/[id]'>) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireMe();
  const data = await read<Talent | null>('sp_talent_profile', { student_id: id });
  if (!data) notFound();
  // Databases without migration 20261225000004 take no interview requests.
  const interview = await read<InterviewTarget | null>('sp_public_interview', { student_id: id }).catch(() => null);
  const { t, locale } = await getMessages();
  const p = data.profile;
  const verified = new Map<string, { slug: string; name_es: string; name_en: string; level: number }>();
  for (const c of data.credentials) for (const k of c.competencies) if ((verified.get(k.slug)?.level ?? 0) < k.level) verified.set(k.slug, k);
  const totalVath = data.credentials.reduce((a, c) => a + Number(c.verified_hours), 0);
  const declared = data.declared_skills.filter((k) => !verified.has(k.slug));
  const cells: HiveCell[] = [
    ...[...verified.values()].sort((a, b) => b.level - a.level).map((k): HiveCell => ({ key: k.slug, label: competencyName(locale, k), level: k.level, state: 'verified' })),
    ...declared.map((k): HiveCell => ({ key: k.slug, label: competencyName(locale, k), state: 'declared' })),
  ].slice(0, 11);
  const facts = [p.career, p.university, p.semester ? fmt(t.certificate.semester, { n: p.semester }) : '', p.location].filter(Boolean).join(DOT);
  const availability = `${t.enums.availability[p.availability as keyof typeof t.enums.availability]}${p.hours_per_week ? `\u00a0· ${p.hours_per_week} h/${t.common.weeksShort}` : ''}`;
  return (
    <>
      <Link href="/talent" transitionTypes={['navegar']} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"><ArrowLeft className="size-4" aria-hidden /> {t.talent.title}</Link>
      <section className="card-dark negra mb-8">
        <div className="panal absolute inset-0" aria-hidden />
        <div className="relative grid items-center gap-8 p-5 sm:p-8 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold leading-tight text-white sm:text-[2.75rem]">{p.full_name}</h1>
            {p.headline && <p className="mt-2 text-lg text-ink-200">{p.headline}</p>}
            {facts && <p className="mt-1 text-ink-300">{facts}</p>}
            <dl className="mt-6 flex flex-wrap gap-x-9 gap-y-4">
              <div className="flex flex-col-reverse justify-end"><dt className="text-[15px] text-ink-300">{t.skillpass.verifiedHours}</dt><dd className="figure gold-text text-4xl leading-none">{formatHours(locale, totalVath)}</dd></div>
              <div className="flex flex-col-reverse justify-end"><dt className="text-[15px] text-ink-300">{plural(t.nouns.projects, data.credentials.length)}</dt><dd className="figure gold-text text-4xl leading-none">{data.credentials.length}</dd></div>
            </dl>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {interview?.can_ask && interview.organization && <InterviewDialog name={p.full_name} studentId={p.id} organization={interview.organization} className="btn-primary" />}
              {interview?.viewer === 'company' && interview.request && !interview.can_ask && (
                <Link href="/interviews" transitionTypes={['navegar']} className="btn-outline btn-linea"><MessagesSquare className="size-4" aria-hidden /> {t.interview.list.title}: {t.interview.status[interview.request.status].toLowerCase()}</Link>
              )}
              {data.can_invite && data.invitable_challenges.length > 0 && (
                <Dialog title={fmt(t.talent.inviteTitle, { name: p.full_name })} triggerClassName={interview?.can_ask ? 'btn-outline btn-linea' : 'btn-primary'} trigger={<><Send className="size-4" aria-hidden /> {t.talent.invite}</>}>
                  <InviteToChallengeForm studentId={p.id} challenges={data.invitable_challenges} />
                </Dialog>
              )}
              <span className="text-ink-200">{availability}</span>
            </div>
          </div>
          {cells.length > 0 && <CompetencyHive cells={cells} label={t.talent.hiveLabel} levelLabel={t.rubric.level} dark />}
        </div>
      </section>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <h2 className="mb-4 text-xl font-bold">{t.publicPages.verifiedProjects}</h2>
          {data.credentials.length === 0 ? <p className="text-ink-600">{t.talent.noProjects}</p> : (
            <ul className="space-y-4">
              {data.credentials.map((c) => (
                <li key={c.code} className="card p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0"><h3 className="text-lg font-bold leading-snug">{c.confidential ? t.skillpass.confidentialProject : c.challenge_title}</h3><p className="text-sm text-ink-600">{[c.confidential ? '' : c.organization_name, formatDate(locale, c.issued_at)].filter(Boolean).join(DOT)}</p></div>
                    <p className="shrink-0 text-right"><span className="figure block text-3xl leading-none">{formatHours(locale, c.verified_hours)}</span><span className="text-sm text-ink-600">{t.common.hours}</span></p>
                  </div>
                  <p className="mt-2.5 text-ink-800">{credentialStory(c, t, locale)}</p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {c.competencies.map((k) => <li key={k.slug} className="inline-flex items-center gap-1.5 rounded-[4px] bg-ink-100 px-2.5 py-1 text-sm"><BadgeCheck className="size-4 text-gold-600" aria-hidden /><span className="font-semibold">{competencyName(locale, k)}</span> <span className="text-ink-600">{t.rubric.levels[k.level as 1 | 2 | 3 | 4 | 5]?.label ?? k.level}</span></li>)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="space-y-8">
          {p.bio && <section><h2 className="text-lg font-bold">{t.publicPages.aboutSelfDeclared}</h2><p className="mt-2 whitespace-pre-line text-ink-800">{p.bio}</p></section>}
          {declared.length > 0 && (
            <section>
              <h2 className="text-lg font-bold">{t.profile.declaredSkills}</h2>
              <p className="mb-3 mt-1 text-sm text-ink-600">{t.talent.declaredExplain}</p>
              <ul className="flex flex-wrap gap-1.5">{declared.map((k) => <li key={k.id}><Badge>{competencyName(locale, k)}</Badge></li>)}</ul>
            </section>
          )}
          {data.assignments.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">{me.profile.role === 'admin' ? t.profile.challenges : t.talent.withYou}</h2>
              <ul className="space-y-3">
                {data.assignments.map((a) => <li key={a.challenge_id}><p className="font-semibold leading-snug">{a.title}</p><StatusBadge status={a.status} label={t.status.assignment[a.status as keyof typeof t.status.assignment]} /></li>)}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
