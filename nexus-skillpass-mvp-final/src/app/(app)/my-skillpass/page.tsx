import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Award, BadgeCheck, Eye, EyeOff, FileCheck2, Globe, Lock, MessagesSquare } from 'lucide-react';
import { setCredentialVerification, updatePrivacy } from '@/actions/profile';
import { CompetencyHive, type HiveCell } from '@/components/competency-hive';
import { CredentialCard } from '@/components/credential-card';
import { ReportIncident } from '@/components/report-incident';
import { ShareCredential } from '@/components/share-credential';
import { PrivacyForm } from '@/components/skillpass-client';
import { SubmitButton } from '@/components/ui/form';
import { CopyButton, PrintButton, WhatsAppLink } from '@/components/ui/interactive';
import { Badge, Card, EmptyState, LinkTabs, PageHeader, SettingsSection } from '@/components/ui/primitives';
import { ConfirmForm, QuickForm } from '@/components/ui/quick-form';
import { credentialName, linkedInAddToProfileUrl } from '@/lib/credentials/open-badge';
import { DOT, competencyName, formatHours } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import { credentialIssuer } from '@/lib/server/open-badges';
import { publicUrl, siteOrigin } from '@/lib/server/urls';
import type { SkillPassMe } from '@/lib/types';

const TABS = ['credentials', 'competencies', 'privacy'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.skillpass.myTitle };
}

export default async function MySkillPassPage({ searchParams }: PageProps<'/my-skillpass'>) {
  const me = await requireMe();
  if (me.profile.role !== 'student') redirect('/profile');
  const { t, locale } = await getMessages();
  const S = t.skillpass;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(String(sp.tab)) ? String(sp.tab) : 'credentials';
  const data = await read<SkillPassMe>('sp_skillpass_me');
  const p = data.profile;
  const demoId = me.mode === 'demo' ? me.demoId : null;
  const skillpassUrl = await publicUrl(`/skillpass/${p.slug}`, demoId);
  const credentials = await Promise.all(data.credentials.map(async (c) => ({ c, url: await publicUrl(`/verify/${c.code}`, demoId) })));
  // Open Badges need the signing key; LinkedIn only needs the public verification page.
  const openBadges = credentialIssuer(await siteOrigin()) !== null;
  const shareable = (c: (typeof data.credentials)[number]) => c.status === 'active' && c.verification_enabled;
  const linkedIn = (c: (typeof data.credentials)[number], url: string) => linkedInAddToProfileUrl({
    name: credentialName(locale, c), organizationName: c.issuer || 'SkillPass by AINDEV NEXUS', organizationId: process.env.LINKEDIN_ORGANIZATION_ID,
    issuedAt: c.issued_at, certUrl: url, certId: c.code,
  });
  const subtitle = [p.career, p.university].filter(Boolean).join(DOT);
  const verified = new Set(data.verified_competencies.map((c) => c.id));
  const declared = data.declared_skills.filter((c) => !verified.has(c.id));
  const cells: HiveCell[] = [
    ...data.verified_competencies.map((c): HiveCell => ({ key: c.id, label: competencyName(locale, c), level: c.level, state: 'verified' })),
    ...declared.map((c): HiveCell => ({ key: c.id, label: competencyName(locale, c), state: 'declared' })),
  ].slice(0, 11);
  const level = (n: number) => t.rubric.levels[n as 1 | 2 | 3 | 4 | 5].label;
  const linea = 'btn-outline btn-linea';
  const totals = [
    plural(t.counts.hours, formatHours(locale, data.totals.verified_vath)), plural(t.counts.projects, data.totals.verified_projects), plural(t.counts.competencies, data.totals.verified_competencies),
  ];

  return (
    <>
      <PageHeader title={S.myTitle} subtitle={S.mySubtitle}
        actions={<>
          {data.credentials.length > 0 && <Link href="/interviews" transitionTypes={['navegar']} className="btn-outline"><MessagesSquare className="size-4" aria-hidden /> {t.interview.list.title}</Link>}
          <Link href="/my-skillpass/constancia" transitionTypes={['navegar']} className="btn-outline"><FileCheck2 className="size-4" aria-hidden /> {t.certificate.title}</Link>
        </>} />

      <section className="card-dark negra mb-8" aria-label={S.myTitle}>
        <div className="panal absolute inset-0" aria-hidden />
        <div className="relative grid items-center gap-8 p-5 sm:p-8 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-gold-400">{p.skillpass_public ? <Globe className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />} {p.skillpass_public ? S.pageIsPublic : S.pageIsPrivate}</p>
            <h2 className="mt-2 text-3xl font-extrabold leading-tight text-white sm:text-4xl">{p.full_name}</h2>
            {subtitle && <p className="mt-1 text-ink-300">{subtitle}</p>}
            <dl className="mt-6 flex flex-wrap gap-x-9 gap-y-4">
              {totals.map((text) => { const [n, ...words] = text.split(' '); return <div key={text} className="flex flex-col-reverse justify-end"><dt className="text-[15px] text-ink-300">{words.join(' ')}</dt><dd className="figure gold-text text-4xl leading-none">{n}</dd></div>; })}
            </dl>
            <div className="mt-7 flex flex-wrap gap-2.5">
              {p.skillpass_public ? (
                <>
                  <WhatsAppLink text={fmt(S.whatsappPass, { url: skillpassUrl })} label={S.sharePass} className="btn-primary" />
                  <CopyButton value={skillpassUrl} label={S.copyLink} className={linea} />
                  <a href={skillpassUrl} target="_blank" rel="noopener" className={linea}><Eye className="size-4" aria-hidden /> {S.viewAsOthers}</a>
                </>
              ) : (
                <ConfirmForm action={updatePrivacy} danger={false} notice={S.published} trigger={<><Globe className="size-4" aria-hidden /> {S.publish}</>} triggerClassName="btn-primary" title={S.publishTitle} text={S.publishText} confirm={S.publish}
                  values={{ skillpass_public: 'true', open_to_opportunities: String(p.open_to_opportunities), public_show_university: String(p.public_show_university), public_show_career: String(p.public_show_career), interviews_open: String(p.interviews_open ?? true), challenge_alerts: String(p.challenge_alerts ?? true) }} />
              )}
            </div>
          </div>
          <CompetencyHive cells={cells} label={S.hiveLabel} levelLabel={t.rubric.level} dark className="max-xl:order-last" />
        </div>
      </section>

      <LinkTabs label={S.myTitle} active={tab} tabs={TABS.map((k) => ({ key: k, label: S.tabs[k], href: `/my-skillpass?tab=${k}`, count: k === 'credentials' ? data.credentials.length : undefined }))} />

      {tab === 'credentials' && (
        <div className="space-y-8">
          {data.in_progress.length > 0 && (
            <Card title={S.inProgress} bodyClassName="">
              <p className="px-5 pb-2 text-[15px] text-ink-600 sm:px-6">{S.inProgressHelp}</p>
              <ul className="divide-y divide-ink-200">
                {data.in_progress.map((x) => (
                  <li key={x.challenge_id}>
                    <Link href={`/workspace/${x.challenge_id}`} transitionTypes={['navegar']} className="group flex items-center gap-4 px-5 py-3.5 transition hover:bg-gold-50 sm:px-6">
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{x.title}</span><span className="block text-sm text-ink-500">{x.organization_name}</span></span>
                      <span className="text-right text-sm"><span className="block font-semibold">{fmt(S.verifiedShort, { hours: formatHours(locale, x.verified_hours) })}</span>{x.pending_hours > 0 && <span className="block text-ink-500">{fmt(S.pendingHours, { hours: formatHours(locale, x.pending_hours) })}</span>}</span>
                      <ArrowRight className="size-4 shrink-0 text-ink-400 transition group-hover:translate-x-1 group-hover:text-gold-600" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {credentials.length === 0 && (
            <EmptyState icon={<Award className="size-6" />} title={S.noCredentials} text={S.noCredentialsText} action={data.in_progress.length === 0 ? <Link href="/challenges" className="btn-primary">{t.nav.discover}</Link> : undefined} />
          )}
          {credentials.map(({ c, url }) => (
            <div key={c.code}>
              <div id={`credential-${c.code}`}>
                <CredentialCard credential={c} holder={p.full_name} subtitle={subtitle} verifyUrl={url} t={t} locale={locale}
                  actions={<>
                    {shareable(c) && (
                      <ShareCredential url={url} title={c.confidential ? S.confidentialProject : c.challenge_title ?? 'SkillPass'} linkedIn={linkedIn(c, url)}
                        badge={openBadges ? { href: `/api/credentials/${c.code}/open-badge`, file: `SkillPass-${c.code}.json` } : undefined} />
                    )}
                    <PrintButton label={S.print} className={linea} target={`credential-${c.code}`} />
                    <a href={url} target="_blank" rel="noopener" className={linea}><Eye className="size-4" aria-hidden /> {S.viewOnline}</a>
                  </>} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-2.5 text-sm text-ink-600">
                <span className="inline-flex items-center gap-2">
                  {c.verification_enabled ? <Eye className="size-4 text-success-600" aria-hidden /> : <EyeOff className="size-4 text-ink-500" aria-hidden />}
                  {c.verification_enabled ? S.credentialPublic : S.credentialHidden}
                </span>
                {c.status === 'active' && (
                  <QuickForm action={setCredentialVerification} values={{ credential_id: c.id, enabled: c.verification_enabled ? 'false' : 'true' }} notice={t.common.saved}>
                    <SubmitButton className={c.verification_enabled ? 'btn-ghost btn-sm' : 'btn-dark btn-sm'}>{c.verification_enabled ? S.disableVerification : S.enableVerification}</SubmitButton>
                  </QuickForm>
                )}
                {c.confidential && <span>{S.confidentialProject}: {c.real_challenge_title}</span>}
                {c.public_evidence.length > 0 && <span>{S.publicEvidence}: {c.public_evidence.map((e) => e.title).join(', ')}</span>}
              </div>
            </div>
          ))}
          {credentials.length > 0 && <p className="max-w-3xl text-sm text-ink-600">{S.makeEvidencePublicHint}</p>}
        </div>
      )}

      {tab === 'competencies' && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card title={S.verifiedCompetencies} bodyClassName="">
            {data.verified_competencies.length === 0 ? <p className="px-5 pb-6 text-ink-600 sm:px-6">{t.profile.noVerified}</p> : (
              <ul className="divide-y divide-ink-200">
                {data.verified_competencies.map((c) => (
                  <li key={c.id} className="flex items-center gap-4 px-5 py-3.5 sm:px-6">
                    <span aria-hidden className="hex figure grid h-11 shrink-0 place-items-center bg-gold-400 text-lg">{c.level}</span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{competencyName(locale, c)}</span><span className="block text-sm text-ink-600">{level(c.level)}&nbsp;· {plural(t.counts.projects, c.challenges)}</span></span>
                    <BadgeCheck className="size-5 shrink-0 text-gold-600" aria-label={t.profile.verifiedBadge} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="space-y-6">
            {data.developing.length > 0 && (
              <Card title={S.developing}>
                <p className="mb-3 text-[15px] text-ink-600">{S.developingHelp}</p>
                <ul className="space-y-2">{data.developing.map((c) => <li key={c.id} className="flex items-baseline justify-between gap-3"><span className="font-semibold">{competencyName(locale, c)}</span><span className="text-sm text-ink-600">{level(c.level)}</span></li>)}</ul>
              </Card>
            )}
            <Card title={S.declared} action={<Link href="/profile?edit=1" className="link text-sm">{t.common.edit}</Link>}>
              <p className="mb-3 text-[15px] text-ink-600">{S.declaredHelp}</p>
              {declared.length === 0 ? <p className="text-ink-500">—</p> : <ul className="flex flex-wrap gap-2">{declared.map((c) => <li key={c.id}><Badge>{competencyName(locale, c)}</Badge></li>)}</ul>}
            </Card>
            <p className="text-sm text-ink-600">{t.rubric.verifiedRule}</p>
          </div>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="pt-2">
          <SettingsSection title={S.privacyTitle} text={<>{S.neverPublic}</>}><div className="card card-pad"><PrivacyForm profile={p} /></div></SettingsSection>
          <SettingsSection title={S.publicUrl} text={p.skillpass_public ? S.publicUrlText : S.pageIsPrivate}>
            <div className="card card-pad">
              <p className="break-all font-mono text-[15px] text-ink-800">{skillpassUrl}</p>
              <div className="mt-4 flex flex-wrap gap-2"><CopyButton value={skillpassUrl} label={S.copyLink} className="btn-outline" />{p.skillpass_public && <WhatsAppLink text={fmt(S.whatsappPass, { url: skillpassUrl })} label="WhatsApp" className="btn-outline" />}</div>
            </div>
          </SettingsSection>
          <ReportIncident entityType="credential" />
        </div>
      )}
    </>
  );
}
