'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/lib/action-state';
import { getLocale } from '@/lib/i18n/server';
import { isCredentialCode } from '@/lib/credentials/code';
import { JOIN_COOKIE, isJoinToken } from '@/lib/join-link';
import { LEGAL_VERSION, legalEntity } from '@/lib/legal/config';
import { fdBool, fdString, runAction } from '@/lib/server/action';
import { DEMO_COOKIE, isUuid } from '@/lib/server/demo-session';
import { SIGNUP_EMAIL_COOKIE } from '@/lib/server/auth-cookies';
import { read, requireSession, write } from '@/lib/server/backend';
import { appOrigin, supabaseConfig } from '@/lib/server/env';
import { captchaToken } from '@/lib/server/captcha';
import { currentRequestContext, reportError } from '@/lib/server/error-log';
import { AppError, isAuthRateLimit, isCaptchaFailure, isMailFailure } from '@/lib/server/errors';
import { LIMITS, clientNetwork, emailIdentity, limitAttempts, recordAttempts } from '@/lib/server/rate-limit';
import { supabaseServer } from '@/lib/server/supabase';
import { forgotSchema, loginSchema, resetSchema, signupSchema } from '@/lib/schemas';
import { safeNextPath } from '@/lib/safety';

/** Remembers, for the confirmation link's lifetime, which address the check-email page talks about. */
async function rememberSignupEmail(email: string) {
  const h = await headers();
  (await cookies()).set(SIGNUP_EMAIL_COOKIE, email, {
    httpOnly: true, sameSite: 'lax', secure: h.get('x-forwarded-proto') === 'https', path: '/', maxAge: 3600,
  });
}

/** Where a new account goes after confirming its e-mail: the university link it came from, or onboarding. */
async function rememberJoinLink(token: string | null) {
  const h = await headers();
  const jar = await cookies();
  if (token) jar.set(JOIN_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: h.get('x-forwarded-proto') === 'https', path: '/', maxAge: 7 * 86_400 });
  else if (jar.has(JOIN_COOKIE)) jar.delete(JOIN_COOKIE);
}
const afterConfirmation = (token: string | null) => (token ? `/join/${token}` : '/onboarding');

async function clearAuthCookies() {
  const jar = await cookies();
  for (const name of [DEMO_COOKIE, SIGNUP_EMAIL_COOKIE]) if (jar.has(name)) jar.delete(name);
}

async function origin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? 'http';
  return appOrigin(host ? `${proto}://${host}` : null);
}

/** A message that never went out is for AINDEV to see (Talent OS → Errores): the person can do nothing about it. */
async function reportMailFailure(kind: 'sign-up' | 'confirmation' | 'recovery', error: { status?: number; message: string } | null) {
  if (error && isMailFailure(error)) reportError(new Error(`Supabase Auth could not send the ${kind} e-mail: ${error.message}`), { source: 'action', ...(await currentRequestContext()) });
}

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const next = safeNextPath(fdString(fd, 'next'));
  const result = await runAction(async () => {
    const input = loginSchema.parse({ email: fdString(fd, 'email'), password: fdString(fd, 'password') });
    // Every attempt counts against the network; only failures count against the account.
    const failures = { rule: LIMITS.loginFailures, id: emailIdentity(input.email) };
    await limitAttempts([{ rule: LIMITS.loginNetwork, id: await clientNetwork() }, { ...failures, mode: 'peek' }]);
    const captcha = captchaToken(fd);
    if (!supabaseConfig()) throw new AppError('supabase_not_configured', 503);
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({ ...input, options: { captchaToken: captcha } });
    if (error) {
      // Supabase checks the password before reporting an unconfirmed address, so this reveals nothing
      // to someone guessing accounts; it saves the owner from a misleading "wrong password".
      if (error.code === 'email_not_confirmed') {
        await rememberSignupEmail(input.email);
        redirect('/signup/check-email?pending=1');
      }
      // Supabase's own per-address limit sees this server, not the visitor: not a failure of this account.
      if (isAuthRateLimit(error)) throw new AppError('rate_limited', 429);
      // A refused CAPTCHA comes before the password is checked: not a failure of this account either.
      if (isCaptchaFailure(error)) throw new AppError('captcha_failed', 400);
      await recordAttempts([failures]);
      throw new AppError('invalid_credentials', 401);
    }
    await clearAuthCookies();
  });
  if (result.ok) redirect(next);
  return result;
}

export async function signup(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = signupSchema.parse({
      full_name: fdString(fd, 'full_name'), email: fdString(fd, 'email'), password: fdString(fd, 'password'), account_type: fdString(fd, 'account_type'),
    });
    // Where the legal texts are live, the account is created only with their acceptance, and the database
    // records it with the account (legal_acceptances, migration 20261113000001).
    const consent = legalEntity() ? { legal_version: LEGAL_VERSION, legal_locale: await getLocale() } : null;
    // Signing up from a university link (/join/<token>): after confirming, the account comes back to the link.
    const joinToken = isJoinToken(fdString(fd, 'join')) ? fdString(fd, 'join') : null;
    // Signing up from a shared challenge (/retos/<id>): the first profile ends there, to apply.
    const challengeId = isUuid(fdString(fd, 'challenge')) ? fdString(fd, 'challenge') : null;
    // Signing up from somebody's credential (/entrevista/<code>): registering the company ends there, to ask for the interview.
    const credential = isCredentialCode(fdString(fd, 'credential')) ? fdString(fd, 'credential') : null;
    if (consent && !fdBool(fd, 'legal')) throw new AppError('legal_required', 400, 'legal');
    await limitAttempts([
      { rule: LIMITS.signupNetwork, id: await clientNetwork() },
      { rule: LIMITS.signupEmail, id: emailIdentity(input.email) },
    ]);
    const captcha = captchaToken(fd);
    if (!supabaseConfig()) throw new AppError('supabase_not_configured', 503);
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        // `locale` is the language this person reads: e-mail notices use it until they choose another.
        // `join_token`, `challenge_id` and `credential_code` keep where they came from: the e-mail leads to onboarding, often on another device (no cookie there).
        data: {
          full_name: input.full_name, account_type: input.account_type, locale: await getLocale(),
          ...(joinToken && input.account_type === 'student' ? { join_token: joinToken } : {}),
          ...(challengeId && input.account_type === 'student' ? { challenge_id: challengeId } : {}),
          ...(credential && input.account_type === 'company' ? { credential_code: credential } : {}), ...consent,
        },
        emailRedirectTo: new URL(`/auth/callback?next=${encodeURIComponent(afterConfirmation(joinToken))}`, await origin()).toString(),
        captchaToken: captcha,
      },
    });
    if (error) {
      // Supabase rolls the sign-up back when the confirmation e-mail can't be sent (SMTP down or
      // misconfigured); say so instead of blaming the visitor's data.
      console.error('[skillpass] sign-up rejected by Supabase Auth', error.status ?? '', error.code ?? '');
      await reportMailFailure('sign-up', error);
      if (isCaptchaFailure(error)) throw new AppError('captcha_failed', 400);
      if (/password/i.test(error.message)) throw new AppError('weak_password', 400);
      if (error.code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message)) throw new AppError('email_rate_limited', 429);
      if (/sending .*email|smtp/i.test(error.message) || (error.status ?? 0) >= 500) throw new AppError('email_send_failed', 503);
      throw new AppError('signup_failed', 400);
    }
    if (data.session) {
      await clearAuthCookies();
      redirect(afterConfirmation(joinToken));
    }
    // A page of its own (not a message inside the form) survives reloads and works without JavaScript.
    await rememberSignupEmail(input.email);
    await rememberJoinLink(joinToken);
    redirect('/signup/check-email');
  }, { revalidate: false });
}

export async function resendConfirmation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const jar = await cookies();
    const parsed = forgotSchema.safeParse({ email: jar.get(SIGNUP_EMAIL_COOKIE)?.value ?? '' });
    const joinCookie = jar.get(JOIN_COOKIE)?.value;
    const joinFromCookie = isJoinToken(joinCookie) ? joinCookie : null;
    await limitAttempts([
      { rule: LIMITS.resendNetwork, id: await clientNetwork() },
      ...(parsed.success ? [{ rule: LIMITS.resendEmail, id: emailIdentity(parsed.data.email) }] : []),
    ]);
    const captcha = captchaToken(fd);
    if (!supabaseConfig()) throw new AppError('supabase_not_configured', 503);
    if (!parsed.success) throw new AppError('signup_email_unknown', 400);
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: parsed.data.email,
      options: {
        emailRedirectTo: new URL(`/auth/callback?next=${encodeURIComponent(afterConfirmation(joinFromCookie))}`, await origin()).toString(),
        captchaToken: captcha,
      },
    });
    if (error) {
      console.error('[skillpass] confirmation resend rejected by Supabase Auth', error.status ?? '', error.code ?? '');
      await reportMailFailure('confirmation', error);
      if (isCaptchaFailure(error)) throw new AppError('captcha_failed', 400);
      if (error.code === 'over_email_send_rate_limit' || error.status === 429) throw new AppError('email_rate_limited', 429);
      if ((error.status ?? 0) >= 500) throw new AppError('email_send_failed_resend', 503);
      // Anything else (already confirmed, unknown address) gets the same answer: no account probing.
    }
    return { message: 'emailResent' };
  }, { revalidate: false });
}

export async function forgotPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { email } = forgotSchema.parse({ email: fdString(fd, 'email') });
    // Limits per address too: nobody can flood someone else's inbox with reset links.
    await limitAttempts([{ rule: LIMITS.forgotNetwork, id: await clientNetwork() }, { rule: LIMITS.forgotEmail, id: emailIdentity(email) }]);
    const captcha = captchaToken(fd);
    if (!supabaseConfig()) throw new AppError('supabase_not_configured', 503);
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: new URL('/auth/callback?next=/reset-password', await origin()).toString(), captchaToken: captcha,
    });
    // A refused CAPTCHA says nothing about the account; otherwise the answer is identical whether or not the
    // account exists (no account enumeration).
    if (isCaptchaFailure(error)) throw new AppError('captcha_failed', 400);
    await reportMailFailure('recovery', error);
    return { message: 'linkSent' };
  }, { revalidate: false });
}

export async function resetPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const input = resetSchema.parse({ password: fdString(fd, 'password'), confirm: fdString(fd, 'confirm') });
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new AppError('auth_required', 401);
    const { error } = await supabase.auth.updateUser({ password: input.password });
    if (error) throw new AppError(error.code === 'same_password' ? 'same_password' : 'weak_password', 400);
  });
  if (result.ok) redirect('/dashboard');
  return result;
}

/** "Eliminar mi cuenta": the password confirms it is the person; the database decides what may go (sp_delete_my_account). */
export async function deleteMyAccount(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requireSession();
    await limitAttempts([{ rule: LIMITS.accountDeletion, id: session.userId }]);
    if (!fdBool(fd, 'confirm')) throw new AppError('field_required', 400, 'confirm');
    if (session.mode === 'supabase') {
      if (!session.email) throw new AppError('forbidden', 403);
      // Checking the password signs in again through Supabase Auth, so it carries the CAPTCHA token too.
      const captcha = captchaToken(fd);
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.signInWithPassword({ email: session.email, password: fdString(fd, 'password'), options: { captchaToken: captcha } });
      if (error) {
        if (isCaptchaFailure(error)) throw new AppError('captcha_failed', 400);
        if (isAuthRateLimit(error)) throw new AppError('rate_limited', 429);
        throw new AppError('wrong_password', 400, 'password');
      }
      // Draft files are only the person's; Storage lets the owner delete them (reviewed files stay with the challenge).
      const preview = await read<{ draft_files: string[] }>('sp_account_deletion_preview');
      if (preview.draft_files.length > 0) await supabase.storage.from('evidence').remove(preview.draft_files);
    }
    await write('sp_delete_my_account', { confirm: 'delete' });
    await clearAuthCookies();
    if (session.mode === 'supabase') {
      try {
        await (await supabaseServer()).auth.signOut({ scope: 'local' });
      } catch {
        /* the user no longer exists; the local session is cleared anyway */
      }
    }
  }, { revalidate: false });
  if (result.ok) redirect('/login?notice=account_deleted');
  return result;
}

export async function logout(): Promise<never> {
  await clearAuthCookies();
  if (supabaseConfig()) {
    try {
      const supabase = await supabaseServer();
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      /* already signed out */
    }
  }
  redirect('/');
}
