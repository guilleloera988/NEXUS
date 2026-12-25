'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { Building2, GraduationCap, Inbox, MailCheck, RotateCw, UserRound } from 'lucide-react';
import { forgotPassword, login, resendConfirmation, resetPassword, signup } from '@/actions/auth';
import { useCaptcha } from '@/components/captcha';
import { LegalConsent } from '@/components/legal-consent';
import { Field, FormFeedback, SubmitButton, useFormAction } from '@/components/ui/form';
import { SupportLine } from '@/components/support-line';
import { Alert, HexIcon } from '@/components/ui/primitives';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';

function NotConfigured() {
  const { t } = useI18n();
  return (
    <Alert tone="gold" className="mb-5">
      <p>{t.auth.notConfigured}</p>
      <Link href="/demo" className="link mt-2 inline-block text-sm">{t.auth.tryDemo}</Link>
    </Alert>
  );
}

export function LoginForm({ next, configured, captchaSiteKey = null, linkInvalid = false, accountDeleted = false }: {
  next: string; configured: boolean; captchaSiteKey?: string | null; linkInvalid?: boolean; accountDeleted?: boolean;
}) {
  const { t } = useI18n();
  const [state, form] = useFormAction(login);
  const captcha = useCaptcha(captchaSiteKey, state.at);
  return (
    <>
      <h1 className="text-[2rem] font-extrabold leading-tight sm:text-4xl">{t.auth.loginTitle}</h1>
      <p className="mt-1.5 text-ink-600">{t.auth.loginSubtitle}</p>
      <div className="mt-6">
        {!configured && <NotConfigured />}
        {linkInvalid && <Alert tone="gold" title={t.auth.linkInvalid.title} className="mb-5">{t.auth.linkInvalid.text}</Alert>}
        {accountDeleted && <Alert tone="success" title={t.auth.accountDeleted.title} className="mb-5">{t.auth.accountDeleted.text}</Alert>}
        <form {...form} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <Field label={t.auth.email} name="email" type="email" autoComplete="email" required />
          <Field label={t.auth.password} name="password" type="password" autoComplete="current-password" required />
          <div className="flex justify-end"><Link href="/forgot-password" className="text-sm font-semibold text-ink-700 hover:text-ink-950">{t.auth.forgot}</Link></div>
          {captcha.field}
          <SubmitButton className="btn-primary w-full" pendingLabel={t.auth.signingIn} disabled={!captcha.ready}>{t.auth.signIn}</SubmitButton>
          <FormFeedback state={state} t={t} />
        </form>
        <p className="mt-6 text-center text-[15px] text-ink-700">{t.auth.noAccount} <Link href="/signup" className="link">{t.auth.createAccount}</Link></p>
        <p className="mt-2 text-center text-sm"><Link href="/demo" className="text-ink-600 underline underline-offset-4 hover:text-ink-950">{t.auth.tryDemo}</Link></p>
        <p className="mt-4 text-center text-sm text-ink-600">{t.auth.trouble} <Link href="/help#account" className="link">{t.errors.getHelp}</Link></p>
      </div>
    </>
  );
}

export function SignupForm({ configured, captchaSiteKey = null, initialType, legal = false, join = null, challenge = null, interview = null }: {
  configured: boolean; captchaSiteKey?: string | null; initialType: 'student' | 'company' | 'university'; legal?: boolean;
  /** A university sign-up link: the account is a student of that university. */
  join?: { token: string; university: string } | null;
  /** A shared challenge: the account is a student who wants to apply to it. */
  challenge?: { id: string; title: string; company: string } | null;
  /** Somebody's credential: the account is a company that wants to interview them. */
  interview?: { code: string; name: string } | null;
}) {
  const { t } = useI18n();
  const [state, form] = useFormAction(signup);
  const captcha = useCaptcha(captchaSiteKey, state.at);
  const [type, setType] = useState(initialType);
  const options = [
    { value: 'student' as const, icon: UserRound, ...t.auth.accountTypes.student },
    { value: 'company' as const, icon: Building2, ...t.auth.accountTypes.company },
    { value: 'university' as const, icon: GraduationCap, ...t.auth.accountTypes.university },
  ];
  return (
    <>
      <h1 className="text-[2rem] font-extrabold leading-tight sm:text-4xl">{t.auth.signupTitle}</h1>
      {!join && !challenge && !interview && <p className="mt-1.5 text-ink-600">{t.auth.signupSubtitle}</p>}
      <div className="mt-6">
        {!configured && <NotConfigured />}
        <form {...form} className="space-y-4">
          {join ? (
            <>
              <input type="hidden" name="account_type" value="student" />
              <input type="hidden" name="join" value={join.token} />
              <Alert tone="gold">{fmt(t.joinLink.signupBanner, { university: join.university })}</Alert>
            </>
          ) : challenge ? (
            <>
              <input type="hidden" name="account_type" value="student" />
              <input type="hidden" name="challenge" value={challenge.id} />
              <Alert tone="gold">{fmt(t.publicChallenge.signupBanner, { title: challenge.title, company: challenge.company })}</Alert>
            </>
          ) : interview ? (
            <>
              <input type="hidden" name="account_type" value="company" />
              <input type="hidden" name="credential" value={interview.code} />
              <Alert tone="gold">{fmt(t.interview.signupBanner, { name: interview.name })}</Alert>
            </>
          ) : (
          <fieldset>
            <legend className="label">{t.auth.accountType}</legend>
            <div className="grid grid-cols-3 gap-2">
              {options.map((o) => (
                <label key={o.value} className={`flex cursor-pointer flex-col items-center gap-2 rounded-[6px] border px-1 py-3.5 text-center transition has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-gold-400 ${type === o.value ? 'border-ink-950 bg-ink-950 text-white' : 'border-ink-200 hover:border-ink-400'}`}>
                  <input type="radio" name="account_type" value={o.value} checked={type === o.value} onChange={() => setType(o.value)} className="sr-only" />
                  <o.icon className={`size-5 ${type === o.value ? 'text-gold-400' : 'text-ink-600'}`} aria-hidden />
                  <span className="text-[13px] font-bold sm:text-sm">{o.title}</span>
                </label>
              ))}
            </div>
            <p className="help" aria-live="polite">{options.find((o) => o.value === type)?.text}</p>
          </fieldset>
          )}
          <Field label={t.auth.fullName} name="full_name" autoComplete="name" required minLength={2} maxLength={160} />
          <Field label={t.auth.email} name="email" type="email" autoComplete="email" required />
          <Field label={t.auth.password} name="password" type="password" autoComplete="new-password" required minLength={10} help={t.auth.passwordHint} />
          {legal ? <LegalConsent /> : <p className="text-[13px] text-ink-600">{t.auth.terms}</p>}
          {captcha.field}
          <SubmitButton className="btn-primary w-full" pendingLabel={t.auth.creating} disabled={!captcha.ready}>{t.auth.createAccount}</SubmitButton>
          <FormFeedback state={state} t={t} />
        </form>
        {!join && !challenge && <p className="mt-5 border-l-2 border-gold-400 pl-3 text-sm text-ink-700">{t.auth.supervisorNote}</p>}
        <p className="mt-6 text-center text-[15px] text-ink-700">{t.auth.haveAccount} <Link href="/login" className="link">{t.auth.signIn}</Link></p>
      </div>
    </>
  );
}

// Supabase refuses a second confirmation e-mail to the same address within 60 s.
const RESEND_COOLDOWN_MS = 60_000;
const subscribeClock = (tick: () => void) => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
};
const clockNow = () => Math.floor(Date.now() / 1000) * 1000;
const noClock = () => null;

/** Shown right after sign-up (and to unconfirmed accounts that try to sign in). */
export function CheckEmailPanel({ email, pending, captchaSiteKey = null }: { email: string | null; pending: boolean; captchaSiteKey?: string | null }) {
  const { t } = useI18n();
  const c = t.auth.checkEmail;
  const [state, form] = useFormAction(resendConfirmation);
  const captcha = useCaptcha(captchaSiteKey, state.at);
  const [openedAt] = useState(() => Date.now());
  const now = useSyncExternalStore(subscribeClock, clockNow, noClock);
  const lastSent = state.at ?? (pending ? null : openedAt);
  // The clock ticks in whole seconds (a stable snapshot), so clamp the rounding to the cooldown.
  const wait = now !== null && lastSent !== null
    ? Math.min(RESEND_COOLDOWN_MS / 1000, Math.max(0, Math.ceil((lastSent + RESEND_COOLDOWN_MS - now) / 1000)))
    : 0;
  return (
    <div>
      <HexIcon tone="gold" className="h-16"><MailCheck className="size-7" /></HexIcon>
      <h1 className="mt-5 text-2xl font-extrabold">{c.title}</h1>
      {pending && <Alert tone="gold" className="mt-4">{c.pending}</Alert>}
      <p className="mt-3 text-ink-600" role="status">
        {email ? <>{c.sentTo} <strong className="break-words font-semibold text-ink-950">{email}</strong></> : c.sentGeneric}
      </p>
      <div className="mt-6">
        <h2 className="font-bold">{c.stepsTitle}</h2>
        <ol className="mt-3 space-y-3">
          {c.steps.map((step, i) => (
            <li key={step} className="flex gap-3 text-ink-800">
              <span className="hex figure grid h-8 shrink-0 place-items-center bg-ink-950 text-[13px] text-gold-400" aria-hidden>{i + 1}</span>
              <span className="pt-1">{step}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-5 flex gap-2.5 border-l-2 border-gold-400 pl-3 text-sm text-ink-700"><Inbox className="size-4 shrink-0" aria-hidden />{c.spam}</p>
      {email ? (
        <form {...form} className="mt-6">
          <p className="font-semibold text-ink-800">{c.resendPrompt}</p>
          {captcha.field && <div className="mt-2">{captcha.field}</div>}
          <SubmitButton className="btn-outline mt-2 w-full" pendingLabel={c.resending} disabled={wait > 0 || !captcha.ready}>
            <RotateCw className="size-4" aria-hidden />{wait > 0 ? fmt(c.resendIn, { seconds: wait }) : c.resend}
          </SubmitButton>
          <FormFeedback state={state} t={t} success={c.resent} />
        </form>
      ) : <p className="mt-6 text-sm text-ink-600">{c.noEmailHint}</p>}
      <Link href="/login" className="btn-primary mt-6 w-full">{c.goToLogin}</Link>
      <p className="mt-4 text-center text-[15px] text-ink-700">{c.wrongEmail} <Link href="/signup" className="link">{c.signupAgain}</Link></p>
      <p className="mt-3 text-center text-sm text-ink-600"><SupportLine template={c.support} subject={t.help.contact.mailSubject} /></p>
    </div>
  );
}

export function ForgotForm({ configured, captchaSiteKey = null }: { configured: boolean; captchaSiteKey?: string | null }) {
  const { t } = useI18n();
  const [state, form] = useFormAction(forgotPassword);
  const captcha = useCaptcha(captchaSiteKey, state.at);
  return (
    <>
      <h1 className="text-[2rem] font-extrabold leading-tight sm:text-4xl">{t.auth.forgotTitle}</h1>
      <p className="mt-1.5 text-ink-600">{t.auth.forgotSubtitle}</p>
      <div className="mt-6">
        {!configured && <NotConfigured />}
        <form {...form} className="space-y-4">
          <Field label={t.auth.email} name="email" type="email" autoComplete="email" required />
          {captcha.field}
          <SubmitButton className="btn-primary w-full" disabled={!captcha.ready}>{t.auth.sendLink}</SubmitButton>
          <FormFeedback state={state} t={t} success={t.auth.linkSent} />
        </form>
        {/* Shown to everyone alike, so it says nothing about the account; someone without one was left waiting for an e-mail. */}
        {state.ok && (
          <div className="mt-4 border-l-2 border-gold-400 pl-3 text-[15px] text-ink-700">
            <p>{t.auth.linkMissing}</p>
            <p className="mt-2">{t.auth.linkNoAccount} <Link href="/signup" className="link">{t.auth.createAccount}</Link></p>
          </div>
        )}
        <p className="mt-6 text-center text-sm"><Link href="/login" className="link">{t.auth.signIn}</Link></p>
      </div>
    </>
  );
}

export function ResetForm() {
  const { t } = useI18n();
  const [state, form] = useFormAction(resetPassword);
  return (
    <>
      <h1 className="text-[2rem] font-extrabold leading-tight sm:text-4xl">{t.auth.resetTitle}</h1>
      <p className="mt-1.5 text-ink-600">{t.auth.resetSubtitle}</p>
      <form {...form} className="mt-6 space-y-4">
        <Field label={t.auth.password} name="password" type="password" autoComplete="new-password" required minLength={10} help={t.auth.passwordHint} />
        <Field label={t.common.confirm} name="confirm" type="password" autoComplete="new-password" required />
        <SubmitButton className="btn-primary w-full">{t.auth.updatePassword}</SubmitButton>
        <FormFeedback state={state} t={t} success={t.auth.passwordUpdated} />
      </form>
    </>
  );
}
