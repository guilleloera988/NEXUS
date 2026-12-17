import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Award, Clock, ExternalLink, FileCheck2, Info } from 'lucide-react';
import { issueHourCertificate } from '@/actions/profile';
import { ActionForm, SubmitButton } from '@/components/ui/form';
import { Alert, Badge, Card, EmptyState, PageHeader, StatCard } from '@/components/ui/primitives';
import { formatDate, formatHours } from '@/lib/format';
import { fmt } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';
import type { MyCertificates } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.certificate.title };
}

export default async function CertificatePage() {
  const me = await requireMe();
  if (me.profile.role !== 'student') redirect('/dashboard');
  const { t, locale } = await getMessages();
  const C = t.certificate;
  // Databases without migration 20261205000001 have no certificates.
  const data = await read<MyCertificates | null>('sp_my_hour_certificates').catch(() => null);
  const demo = me.mode === 'demo' && me.demoId ? `?demo=${me.demoId}` : '';
  const back = <Link href="/my-skillpass" className="btn-outline">{t.common.back}</Link>;
  if (!data) return <><PageHeader kicker="SkillPass" title={C.title} actions={back} /><EmptyState icon={<FileCheck2 className="size-6" />} title={C.unavailable} /></>;
  const p = data.preview;
  const progress = p.hours_goal ? Math.min(100, Math.round((Number(p.total_hours) * 100) / p.hours_goal)) : null;

  return (
    <>
      <PageHeader kicker="SkillPass" title={C.title} subtitle={C.subtitle} actions={back} />
      {p.credentials.length === 0 ? (
        <EmptyState icon={<Award className="size-6" />} title={C.nothingYet} text={C.nothingYetText}
          action={<Link href="/my-skillpass?tab=privacy" className="btn-outline btn-sm">{t.skillpass.tabs.privacy}</Link>} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
          <Card title={C.previewTitle}>
            <p className="text-sm text-ink-600">{C.previewText}</p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div><dt className="text-xs text-ink-500">{C.student}</dt><dd className="font-semibold">{p.student_name}</dd></div>
              <div><dt className="text-xs text-ink-500">{C.university}</dt><dd className="font-semibold">{p.university ?? C.noUniversity}</dd></div>
            </dl>
            <ul className="mt-4 divide-y divide-ink-100">
              {p.credentials.map((c) => (
                <li key={c.code} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.confidential ? t.skillpass.confidentialProject : c.challenge_title}</span>
                    <span className="block truncate text-xs text-ink-500">{c.confidential ? null : <>{c.organization_name} · </>}<span className="font-mono">{c.code}</span></span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatHours(locale, c.verified_hours)} h</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex gap-2 rounded-xl bg-ink-50 p-3 text-xs text-ink-600"><Info className="size-4 shrink-0" aria-hidden />{C.onlyVerifiable}</p>
            <ActionForm action={issueHourCertificate} className="mt-5">
              <SubmitButton className="btn-primary w-full sm:w-auto" pendingLabel={C.issuing}><FileCheck2 className="size-4" aria-hidden /> {C.issue}</SubmitButton>
            </ActionForm>
          </Card>
          <div className="space-y-4">
            <StatCard icon={<Clock className="size-5" />} label={C.totalHours} value={formatHours(locale, p.total_hours)} accent />
            {progress !== null && p.hours_goal && (
              <StatCard icon={<Award className="size-5" />} label={fmt(C.goalShort, { goal: formatHours(locale, p.hours_goal) })} value={`${progress}%`} />
            )}
            <Alert tone="info">{C.forUniversity}</Alert>
          </div>
        </div>
      )}

      {data.certificates.length > 0 && (
        <Card title={C.issuedTitle} className="mt-6" bodyClassName="overflow-x-auto">
          <table className="table min-w-[560px]">
            <thead><tr><th scope="col">{C.colCode}</th><th scope="col">{C.colDate}</th><th scope="col" className="text-right">{C.colHours}</th><th scope="col">{C.colStatus}</th><th scope="col"><span className="sr-only">{C.open}</span></th></tr></thead>
            <tbody>
              {data.certificates.map((c) => (
                <tr key={c.code}>
                  <td className="font-mono text-sm">{c.code}</td>
                  <td className="text-sm">{formatDate(locale, c.issued_at)}</td>
                  <td className="text-right font-semibold">{formatHours(locale, c.total_hours)}</td>
                  <td><Badge tone={c.status === 'active' ? 'success' : 'danger'}>{C.status[c.status]}</Badge></td>
                  <td className="text-right"><Link href={`/verify/${c.code}${demo}`} className="btn-ghost btn-sm"><ExternalLink className="size-4" aria-hidden /> {C.open}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
