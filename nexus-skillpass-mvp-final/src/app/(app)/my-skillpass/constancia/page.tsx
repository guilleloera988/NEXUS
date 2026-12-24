import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Award, ChevronDown, ExternalLink, FileCheck2 } from 'lucide-react';
import { issueHourCertificate } from '@/actions/profile';
import { ActionForm, SubmitButton } from '@/components/ui/form';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/primitives';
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
  const back = <Link href="/my-skillpass" transitionTypes={['navegar']} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"><ArrowLeft className="size-4" aria-hidden /> {t.skillpass.myTitle}</Link>;
  if (!data) return <>{back}<PageHeader title={C.title} /><EmptyState icon={<FileCheck2 className="size-6" />} title={C.unavailable} /></>;
  const p = data.preview;

  return (
    <>
      {back}
      <PageHeader title={C.title} subtitle={C.subtitle} />
      {p.credentials.length === 0 ? (
        <EmptyState icon={<Award className="size-6" />} title={C.nothingYet} text={C.nothingYetText}
          action={<Link href="/my-skillpass?tab=privacy" className="btn-outline">{t.skillpass.tabs.privacy}</Link>} />
      ) : (
        <section className="card grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="p-5 sm:p-7">
            <h2 className="text-lg font-bold">{C.previewTitle}</h2>
            <p className="mt-3 font-display text-2xl font-bold leading-tight">{p.student_name}</p>
            <p className="text-ink-600">{p.university ?? C.noUniversity}</p>
            <ul className="mt-5 divide-y divide-ink-200 border-y border-ink-200">
              {p.credentials.map((c) => (
                <li key={c.code} className="flex items-baseline justify-between gap-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{c.confidential ? t.skillpass.confidentialProject : c.challenge_title}</span>
                    <span className="block text-sm text-ink-600">{c.confidential ? null : <>{c.organization_name}&nbsp;· </>}<span className="font-mono text-[13px]">{c.code}</span></span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatHours(locale, c.verified_hours)} h</span>
                </li>
              ))}
            </ul>
            <details className="group mt-3">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-ink-700 [&::-webkit-details-marker]:hidden">{C.whatCounts} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
              <p className="max-w-2xl text-[15px] text-ink-700">{C.onlyVerifiable} {C.previewText}</p>
            </details>
          </div>
          <div className="negra relative flex flex-col items-start justify-center gap-5 bg-ink-950 p-6 text-white sm:p-7">
            <div className="panal absolute inset-0" aria-hidden />
            <div className="relative">
              <p className="figure text-6xl leading-none text-gold-400">{formatHours(locale, p.total_hours)}</p>
              <p className="mt-2 text-ink-200">{C.totalHours}</p>
              {p.hours_goal ? <p className="mt-1 text-sm text-ink-300">{fmt(C.goalShort, { goal: formatHours(locale, p.hours_goal) })}</p> : null}
            </div>
            <ActionForm action={issueHourCertificate} className="relative w-full">
              <SubmitButton className="btn-primary w-full" pendingLabel={C.issuing}><FileCheck2 className="size-4" aria-hidden /> {C.issue}</SubmitButton>
            </ActionForm>
            <p className="relative text-sm text-ink-300">{C.forUniversity}</p>
          </div>
        </section>
      )}

      {data.certificates.length > 0 && (
        <Card title={C.issuedTitle} className="mt-6" scrollLabel={C.issuedTitle}>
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
