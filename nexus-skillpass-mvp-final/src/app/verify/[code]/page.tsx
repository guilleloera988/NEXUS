import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, CheckCircle2, ExternalLink, FileText, SearchX, ShieldAlert, ShieldCheck } from 'lucide-react';
import { CredentialCard, credentialStory } from '@/components/credential-card';
import { HoursCertificate, VerificationBanner } from '@/components/hours-certificate';
import { InterviewBand } from '@/components/interview-band';
import { DemoNotice, PublicDemoGuide } from '@/components/public-demo-guide';
import { PublicFooter, PublicHeader } from '@/components/shell/public-chrome';
import { CopyButton, PrintButton } from '@/components/ui/interactive';
import { HexIcon } from '@/components/ui/primitives';
import { DOT, formatDate, formatDateTime, formatHours } from '@/lib/format';
import { fmt, plural } from '@/lib/i18n';
import { getMessages } from '@/lib/i18n/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { hoursText, shareMeta } from '@/lib/server/share-image';
import { publicUrl } from '@/lib/server/urls';
import type { InterviewTarget, PublicCertificate, PublicVerification } from '@/lib/types';

const CODE = /^SKP-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/;
/** Hours certificates (constancias) have their own code and are verified on the same page. */
const CERTIFICATE = /^CST-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/;

async function loadCertificate(code: string, demo: string | null) {
  if (!CERTIFICATE.test(code)) return null;
  // Databases without migration 20261205000001 have no certificates.
  return publicRead<PublicCertificate>('sp_public_hour_certificate', { code }, demo).catch(() => null);
}

async function load(code: string, demo: string | null) {
  if (!CODE.test(code)) return null;
  return publicRead<PublicVerification>('sp_public_credential', { code }, demo);
}

export async function generateMetadata({ params, searchParams }: PageProps<'/verify/[code]'>): Promise<Metadata> {
  const { t, locale } = await getMessages();
  const S = t.sharePreview;
  const code = decodeURIComponent((await params).code).toUpperCase();
  const { demo: param } = await searchParams;
  const demo = typeof param === 'string' && isUuid(param) ? param : null;
  const image = `/og/verify/${code}${demo ? `?demo=${demo}` : ''}`;
  if (CERTIFICATE.test(code)) {
    const cert = await loadCertificate(code, demo);
    const shown = cert?.status === 'active' ? cert.certificate : null;
    return {
      title: `${t.certificate.title} · ${code}`,
      description: cert?.certificate ? `${cert.certificate.student_name} · ${cert.certificate.total_hours} h` : cert ? t.certificate.revoked : t.certificate.notFound,
      robots: { index: false, follow: false },
      ...(shown && shareMeta(locale, { image, title: fmt(S.certificate.title, { name: shown.student_name }),
        description: fmt(S.certificate.text, { hours: hoursText(locale, shown.total_hours), projects: plural(t.counts.projects, shown.credentials.length) }) })),
    };
  }
  const data = await load(code, demo).catch(() => null);
  const c = data?.verification.status === 'valid' ? data.credential : null;
  return {
    title: `${t.publicPages.verifyTitle} · ${code}`,
    description: data ? `${data.holder.full_name} · ${data.credential.challenge_title ?? t.skillpass.confidentialProject}` : t.publicPages.notFound,
    robots: { index: false, follow: false },
    ...(data && c && shareMeta(locale, { image, title: fmt(S.credential.title, { name: data.holder.full_name, challenge: c.challenge_title ?? t.skillpass.confidentialProject }),
      description: fmt(c.organization_name ? S.credential.text : S.credential.textConfidential, { hours: hoursText(locale, c.verified_hours), organization: c.organization_name ?? '' }) })),
  };
}

export default async function VerifyCredentialPage({ params, searchParams }: PageProps<'/verify/[code]'>) {
  const raw = decodeURIComponent((await params).code);
  const code = raw.toUpperCase().trim();
  if (code.length > 40) notFound();
  const demoParam = (await searchParams).demo;
  const demo = typeof demoParam === 'string' && isUuid(demoParam) ? demoParam : null;
  const { t, locale } = await getMessages();
  const P = t.publicPages;
  if (CERTIFICATE.test(code)) return <CertificatePage code={code} demo={demo} />;
  const [data, interview] = await Promise.all([
    load(code, demo),
    // Only for a credential in force. Databases without migration 20261225000004 take no requests, and neither do some students.
    CODE.test(code) ? publicRead<InterviewTarget>('sp_public_interview', { code }, demo).catch(() => null) : null,
  ]);
  const url = await publicUrl(`/verify/${code}`, demo);
  const checked = data ? fmt(P.checkedAt, { date: formatDateTime(locale, data.verification.checked_at) }) : '';
  const evidence = data?.credential.public_evidence ?? [];

  return (
    <>
      <PublicHeader />
      <PublicDemoGuide />
      {data?.credential.is_demo && <DemoNotice text={P.demoNotice} />}
      <main id="main" className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {!data ? (
          <NotFoundCode title={P.notFound} text={P.notFoundText} code={code} action={P.verifyTitle} />
        ) : (
          <>
            {data.verification.status === 'valid'
              ? <VerificationBanner box="border-success-600/30 bg-success-50" tone="success" text="text-success-700" Icon={ShieldCheck} title={P.valid} body={P.validText} checked={checked} />
              : <VerificationBanner box="border-danger-600/30 bg-danger-50" tone="danger" text="text-danger-700" Icon={ShieldAlert} title={P.revoked} body={P.revokedText} checked={checked} />}

            <CredentialCard credential={data.credential} holder={data.holder.full_name} subtitle={[data.holder.career, data.holder.university].filter(Boolean).join(DOT)}
              verifyUrl={url} t={t} locale={locale}
              actions={<>
                {data.holder.skillpass_slug && <Link href={`/skillpass/${data.holder.skillpass_slug}${demo ? `?demo=${demo}` : ''}`} className={interview?.open ? 'btn-outline btn-linea' : 'btn-primary'}>{P.viewSkillpass} <ArrowRight className="size-4" aria-hidden /></Link>}
                <CopyButton value={url} label={t.skillpass.copyLink} className="btn-outline btn-linea" />
                <PrintButton label={t.skillpass.print} className="btn-outline btn-linea" />
              </>} />

            {data.verification.status === 'valid' && interview?.open && <InterviewBand name={data.holder.full_name} code={code} demo={demo} t={t} className="card card-pad mt-6" />}

            <div className={`mt-10 grid gap-10 print:mt-5 print:gap-6 print:text-[13px] ${evidence.length > 0 || data.credential.confidential ? 'md:grid-cols-2' : ''}`}>
              <section>
                <h2 className="text-xl font-bold">{P.howVerified}</h2>
                <p className="mt-2 text-ink-800">{credentialStory(data.credential, t, locale)} {P.howVerifiedText}</p>
                <ul className="mt-3 space-y-1.5">
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success-600" aria-hidden />{plural(t.counts.evidenceApproved, data.credential.evidence_approved)}</li>
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success-600" aria-hidden />{plural(t.counts.hoursVerified, formatHours(locale, data.credential.verified_hours))}</li>
                </ul>
                <p className="mt-4 text-sm text-ink-600">{P.notOfficial} {t.vath.disclaimer}</p>
              </section>
              {data.credential.confidential && evidence.length === 0 ? <p className="self-start border-l-2 border-gold-400 pl-4 text-ink-700">{t.skillpass.confidentialHelp}</p> : evidence.length > 0 && (
                <section>
                  <h2 className="text-xl font-bold">{t.skillpass.publicEvidence}</h2>
                  <ul className="mt-3 divide-y divide-ink-200 border-y border-ink-200">
                    {evidence.map((e) => (
                      <li key={e.id}>
                        <a href={e.has_file ? `/api/public/evidence/${e.id}${demo ? `?demo=${demo}` : ''}` : e.url ?? '#'} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-3 py-3 transition hover:bg-gold-50">
                          {e.has_file ? <FileText className="size-5 text-gold-600" aria-hidden /> : <ExternalLink className="size-5 text-gold-600" aria-hidden />}
                          <span className="flex-1 font-semibold">{e.title}</span>
                          <span className="text-sm text-ink-600">{t.enums.evidenceKind[e.kind]}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
      </main>
      <PublicFooter />
    </>
  );
}

function NotFoundCode({ title, text, code, action }: { title: string; text: string; code: string; action: string }) {
  return (
    <section className="py-10 text-center sm:py-16">
      <HexIcon tone="neutral" className="h-16"><SearchX className="size-7" /></HexIcon>
      <h1 className="mt-5 text-3xl font-extrabold">{title}</h1>
      <p className="mx-auto mt-2 max-w-md text-ink-700">{text}</p>
      <p className="mt-3 break-all font-mono text-ink-600">{code}</p>
      <Link href="/verify" className="btn-primary mt-6">{action}</Link>
    </section>
  );
}

async function CertificatePage({ code, demo }: { code: string; demo: string | null }) {
  const { t, locale } = await getMessages();
  const P = t.publicPages;
  const data = await loadCertificate(code, demo);
  const url = await publicUrl(`/verify/${code}`, demo);
  return (
    <>
      <PublicHeader />
      <PublicDemoGuide />
      {data?.is_demo && <DemoNotice text={P.demoNotice} />}
      <main id="main" className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {!data ? (
          <NotFoundCode title={t.certificate.notFound} text={t.certificate.notFoundText} code={code} action={P.verifyTitle} />
        ) : !data.certificate ? (
          // The person deleted the account: the code is answered for, their data is not shown any more.
          <section className="card border-danger-600/30 p-8 text-center" role="status">
            <HexIcon tone="danger" className="h-16"><ShieldAlert className="size-7" /></HexIcon>
            <h1 className="mt-4 text-2xl font-extrabold text-danger-700">{t.certificate.revoked}</h1>
            <p className="mx-auto mt-2 max-w-md text-ink-700">{t.certificate.revokedText}</p>
            <p className="mt-3 font-mono text-sm text-ink-600">{data.code}</p>
            <p className="mt-1 text-xs text-ink-500">{fmt(t.certificate.issuedOn, { date: formatDate(locale, data.issued_at) })}&nbsp;· {fmt(P.checkedAt, { date: formatDateTime(locale, data.verification.checked_at) })}</p>
          </section>
        ) : (
          <>
            <div className="no-print mb-4 flex flex-wrap justify-end gap-2">
              <CopyButton value={url} label={t.skillpass.copyLink} className="btn-outline" />
              <PrintButton label={t.certificate.print} className="btn-primary" />
            </div>
            <HoursCertificate data={data} certificate={data.certificate} url={url} t={t} locale={locale} />
          </>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
