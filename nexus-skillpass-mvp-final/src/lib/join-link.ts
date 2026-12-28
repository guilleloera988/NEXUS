/** A university sign-up link token: 22 URL-safe characters (migration 20261203000001). */
export const JOIN_TOKEN = /^[A-Za-z0-9_-]{22}$/;
export const isJoinToken = (value: unknown): value is string => typeof value === 'string' && JOIN_TOKEN.test(value);
/** Remembers, across the confirmation e-mail, which link a new account came from (used to resend it). */
export const JOIN_COOKIE = 'sp_join';
