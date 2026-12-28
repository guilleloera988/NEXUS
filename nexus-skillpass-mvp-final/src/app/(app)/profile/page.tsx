import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Building2, CalendarDays, GraduationCap, MapPin, Pencil } from 'lucide-react';
import { AccountDataCard } from '@/components/account-data';
import { StaffProfileForm, StudentProfileForm } from '@/components/profile-client';
import { Avatar, PageHeader, SettingsSection } from '@/components/ui/primitives';
import { UniversityRequestStatus } from '@/components/university-status';
import { DOT, competencyName } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { captchaSiteKey } from '@/lib/server/env';
import type { DeletionPreview, Lookups, MyUniversity, SkillPassMe } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.nav.profile };
}

export default async function ProfilePage({ searchParams }: PageProps<'/profile'>) {
  const me = await requireMe();
  const { t, locale } = await getMessages();
  const P = t.profile;
  const editing = (await searchParams).edit === '1';
  // Databases without migration 20261203000003 have no export or self-service deletion: the card is left out.
  const deletion = editing ? null : await read<DeletionPreview>('sp_account_deletion_preview').catch(() => null);
  const account = deletion && (
    <SettingsSection id="cuenta" title={t.account.title} text={t.account.text}><div className="card card-pad"><AccountDataCard preview={deletion} needsPassword={me.mode === 'supabase'} captchaSiteKey={captchaSiteKey()} /></div></SettingsSection>
  );

  if (me.profile.role !== 'student') {
    return (
      <>
        <PageHeader title={P.staffTitle} />
        <SettingsSection title={t.roles[me.profile.role]} text={P.staffText}><div className="card card-pad"><StaffProfileForm profile={me.profile} /></div></SettingsSection>
        {me.memberships.length > 0 && (
          <SettingsSection title={t.nav.organization}>
            <ul className="card divide-y divide-ink-200">
              {me.memberships.map((m) => (
                <li key={m.organization_id}>
                  <Link href="/organization" transitionTypes={['navegar']} className="group flex items-center gap-4 px-5 py-4 transition hover:bg-gold-50 sm:px-6">
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{m.organization.name}</span><span className="block text-sm text-ink-600">{t.enums.memberRole[m.member_role as keyof typeof t.enums.memberRole]}&nbsp;· {t.status.organization[m.organization.verification_status]}</span></span>
                    <ArrowRight className="size-4 shrink-0 text-ink-400 transition group-hover:translate-x-1 group-hover:text-gold-600" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </SettingsSection>
        )}
        {account}
      </>
    );
  }

  const [pass, lookups] = await Promise.all([
    read<SkillPassMe>('sp_skillpass_me'),
    editing ? read<Lookups>('sp_lookups') : Promise.resolve(null),
  ]);
  // Databases without migration 20261103000001 have no membership verification.
  const membership = await read<MyUniversity>('sp_my_university').catch(() => null);
  const p = pass.profile;
  const verifiedIds = new Set(pass.verified_competencies.map((c) => c.id));
  // A declared skill that was later verified is shown only once, among the proven ones.
  const declaredOnly = pass.declared_skills.filter((c) => !verifiedIds.has(c.id));

  if (editing && lookups) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={P.editTitle} actions={<Link href="/profile" className="btn-outline">{t.common.cancel}</Link>} />
        <div className="card card-pad"><StudentProfileForm profile={p} lookups={lookups} declared={pass.declared_skills.map((c) => c.id)} membership={membership} /></div>
      </div>
    );
  }

  const facts = [
    { icon: GraduationCap, label: t.onboarding.student.career, value: [p.career, p.semester ? fmt(t.certificate.semester, { n: p.semester }) : ''].filter(Boolean).join(DOT) },
    { icon: Building2, label: t.onboarding.student.university, value: p.university },
    { icon: MapPin, label: t.onboarding.student.location, value: p.location },
    { icon: CalendarDays, label: t.onboarding.student.availability, value: `${t.enums.availability[p.availability as keyof typeof t.enums.availability]}${p.hours_per_week ? `\u00a0· ${p.hours_per_week} h/${t.common.weeksShort}` : ''}` },
  ].filter((f) => f.value);
  const edit = <Link href="/profile?edit=1" className="link text-sm">{t.common.edit}</Link>;

  return (
    <>
      <PageHeader title={P.title} subtitle={P.subtitle} actions={<Link href="/profile?edit=1" className="btn-dark"><Pencil className="size-4" aria-hidden /> {P.edit}</Link>} />
      <UniversityRequestStatus membership={membership} t={t} className="mb-6" />
      <section className="card mb-8 flex flex-col items-start gap-5 p-5 sm:flex-row sm:p-7">
        <Avatar name={p.full_name} size="xl" />
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">{p.full_name}</h2>
          {p.headline && <p className="mt-1 text-lg text-ink-700">{p.headline}</p>}
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
            {facts.map((f) => <div key={f.label} className="flex items-start gap-2"><f.icon className="mt-0.5 size-4.5 shrink-0 text-gold-600" aria-hidden /><dt className="sr-only">{f.label}</dt><dd>{f.value}</dd></div>)}
          </dl>
          {p.bio && <p className="mt-4 max-w-2xl whitespace-pre-line text-ink-800">{p.bio}</p>}
        </div>
      </section>

      <SettingsSection title={P.mySkills} text={P.mySkillsText} action={edit}>
        {declaredOnly.length === 0 ? <p className="text-ink-600">{P.noSkills}</p> : <ul className="flex flex-wrap gap-2">{declaredOnly.map((c) => <li key={c.id} className="rounded-[4px] border border-ink-200 bg-white px-3 py-1.5 text-[15px] font-semibold">{competencyName(locale, c)}</li>)}</ul>}
        {p.interests.length > 0 && <><h3 className="mb-2 mt-6 font-bold">{P.interests}</h3><p className="text-ink-800">{p.interests.map((i) => t.enums.interests[i as keyof typeof t.enums.interests] ?? i).join(DOT)}</p></>}
      </SettingsSection>
      <SettingsSection title={P.provenTitle} text={P.provenText} action={<Link href="/my-skillpass" transitionTypes={['navegar']} className="link text-sm">{t.dashboard.student.openSkillpass}</Link>}>
        {pass.verified_competencies.length === 0 ? <p className="text-ink-600">{P.noVerified}</p> : (
          <ul className="flex flex-wrap gap-2">{pass.verified_competencies.map((c) => <li key={c.id} className="inline-flex items-center gap-2 rounded-[4px] bg-gold-100 px-3 py-1.5 text-[15px]"><BadgeCheck className="size-4.5 text-gold-700" aria-hidden /><span className="font-semibold">{competencyName(locale, c)}</span><span className="text-ink-700">{t.rubric.levels[c.level as 1 | 2 | 3 | 4 | 5].label}</span></li>)}</ul>
        )}
      </SettingsSection>
      {account}
    </>
  );
}
