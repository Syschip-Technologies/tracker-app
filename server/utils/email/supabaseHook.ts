import crypto from 'node:crypto';
import { z } from 'zod';
import { runtimeEnv } from '../runtimeEnv';
import { authTemplates, type RenderedEmail } from './templates';
import type { EmailConfig } from './config';
import type { OutgoingEmail } from './transport';

const TOLERANCE_SECONDS = 5 * 60;

/** Standard Webhooks verification used by Supabase Auth hooks.
 * Secret format: `v1,whsec_<base64>`; signed content `${id}.${timestamp}.${body}`;
 * header `webhook-signature` holds space-separated `v1,<base64>` candidates. */
export function verifyHookSignature(
  rawBody: string,
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null },
  secret: string,
  nowMs = Date.now()
): boolean {
  const key = secret.trim().replace(/^v1,/, '').replace(/^whsec_/, '');
  if (!key || !headers.id || !headers.timestamp || !headers.signature) return false;
  if (!/^\d+$/.test(headers.timestamp)) return false;
  const timestamp = Number(headers.timestamp);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Math.floor(nowMs / 1000) - timestamp) > TOLERANCE_SECONDS) return false;
  let keyBytes: Buffer;
  try { keyBytes = Buffer.from(key, 'base64'); } catch { return false; }
  if (!keyBytes.length) return false;
  const expected = crypto.createHmac('sha256', keyBytes).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest();
  return headers.signature.split(' ').some((candidate) => {
    const [version, value] = candidate.split(',', 2);
    if (version !== 'v1' || !value) return false;
    const provided = Buffer.from(value, 'base64');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  });
}

const optionalString = z.string().max(2048).optional().nullable().transform(value => value || '');

export const hookPayloadSchema = z.object({
  user: z.object({
    id: z.string().min(1).max(200),
    email: optionalString,
    new_email: optionalString
  }).passthrough(),
  email_data: z.object({
    token: optionalString,
    token_hash: optionalString,
    redirect_to: optionalString,
    email_action_type: z.string().min(1).max(100),
    token_new: optionalString,
    token_hash_new: optionalString
  }).passthrough()
}).passthrough();

export type HookPayload = z.infer<typeof hookPayloadSchema>;

export class UnsupportedHookAction extends Error {}

const SECURITY_NOTICES: Record<string, string> = {
  password_changed_notification: 'Your account password was changed.',
  email_changed_notification: 'The email address on your account was changed.',
  phone_changed_notification: 'The phone number on your account was changed.',
  identity_linked_notification: 'A new sign-in method was linked to your account.',
  identity_unlinked_notification: 'A sign-in method was removed from your account.',
  mfa_factor_enrolled_notification: 'A two-step verification method was added to your account.',
  mfa_factor_unenrolled_notification: 'A two-step verification method was removed from your account.'
};

/** Supabase's own verify endpoint, the same link `{{ .ConfirmationURL }}` produces, so the
 * existing /confirm and PKCE handling keep working unchanged. */
function verifyUrl(config: EmailConfig, tokenHash: string, type: string, redirectTo: string) {
  const params = new URLSearchParams({ token: tokenHash, type });
  if (redirectTo) params.set('redirect_to', redirectTo);
  return `${config.supabaseUrl}/auth/v1/verify?${params.toString()}`;
}

/** Origin of Supabase's already allow-listed `redirect_to`, else the configured web origin. */
function linkOrigin(redirectTo: string) {
  let origin = '';
  try { origin = redirectTo ? new URL(redirectTo).origin : ''; } catch { /* fall back */ }
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin)) origin = runtimeEnv('NUXT_PUBLIC_WEB_ORIGIN').replace(/\/+$/, '');
  return origin;
}

/** Signup links open our own /confirm with the token hash, which that page verifies itself
 * (`verifyOtp`), for the same reason as recovery below: Supabase's verify endpoint confirms the
 * address and then returns a PKCE code only the browser that signed up can exchange, so a link
 * opened on another device or browser confirmed the account but showed "Verification failed", and
 * a second click said the link had expired. Keeps the signup page's own query (source, redirect). */
function signupUrl(tokenHash: string, redirectTo: string) {
  const origin = linkOrigin(redirectTo);
  if (!origin) throw new UnsupportedHookAction('signup_origin_missing');
  let target = new URL('/confirm?source=signup', origin);
  try {
    const requested = new URL(redirectTo);
    if (requested.origin === origin && requested.pathname === '/confirm') target = requested;
  } catch { /* keep the default */ }
  target.searchParams.set('token_hash', tokenHash);
  target.searchParams.set('type', 'signup');
  return target.toString();
}

/** Recovery links open our own /update-password with the token hash, which that page verifies
 * itself (`verifyOtp`). Supabase's verify endpoint would instead return a PKCE code that only the
 * browser origin that requested the reset can exchange; anywhere else the exchange fails and the
 * page would change the password of whichever account was already signed in. Supabase has already
 * validated `redirect_to` against its allow-list, so only its origin is reused. */
function recoveryUrl(tokenHash: string, redirectTo: string) {
  const origin = linkOrigin(redirectTo);
  if (!origin) throw new UnsupportedHookAction('recovery_origin_missing');
  return `${origin}/update-password?${new URLSearchParams({ token_hash: tokenHash, type: 'recovery' }).toString()}`;
}

/** Maps one hook call to the emails it must produce (email change can need two). */
export function buildHookEmails(payload: HookPayload, config: EmailConfig): OutgoingEmail[] {
  const { user, email_data: data } = payload;
  const action = data.email_action_type;
  const message = (to: string, rendered: RenderedEmail): OutgoingEmail => ({
    to, from: config.fromAuth, ...(config.replyTo ? { replyTo: config.replyTo } : {}), ...rendered
  });
  const requireEmail = (address: string) => {
    if (!address) throw new UnsupportedHookAction('missing_recipient');
    return address;
  };
  switch (action) {
    case 'signup':
      return [message(requireEmail(user.email), authTemplates.confirmSignup({
        url: signupUrl(data.token_hash, data.redirect_to), code: data.token
      }))];
    case 'invite':
      return [message(requireEmail(user.email), authTemplates.invite({ url: verifyUrl(config, data.token_hash, 'invite', data.redirect_to) }))];
    case 'magiclink':
    case 'email':
      return [message(requireEmail(user.email), authTemplates.verificationCode({ code: data.token }))];
    case 'recovery':
      return [message(requireEmail(user.email), authTemplates.resetPassword({
        url: recoveryUrl(data.token_hash, data.redirect_to)
      }))];
    case 'reauthentication':
      return [message(requireEmail(user.email), authTemplates.reauthentication({ code: data.token }))];
    case 'email_change': {
      // Field names are reversed upstream: token_hash_new pairs with the CURRENT address and
      // `token`; token_hash pairs with the NEW address and `token_new`.
      const newEmail = requireEmail(user.new_email);
      if (data.token_hash_new && user.email) {
        return [
          message(user.email, authTemplates.confirmEmailChange({
            url: verifyUrl(config, data.token_hash_new, 'email_change', data.redirect_to), code: data.token, target: 'current', newEmail
          })),
          message(newEmail, authTemplates.confirmEmailChange({
            url: verifyUrl(config, data.token_hash, 'email_change', data.redirect_to), code: data.token_new || data.token, target: 'new', newEmail
          }))
        ];
      }
      return [message(newEmail, authTemplates.confirmEmailChange({
        url: verifyUrl(config, data.token_hash, 'email_change', data.redirect_to), code: data.token_new || data.token, target: 'new', newEmail
      }))];
    }
    default: {
      const notice = SECURITY_NOTICES[action];
      if (!notice) throw new UnsupportedHookAction('unsupported_action');
      return [message(requireEmail(user.email), authTemplates.securityNotice({ message: notice }))];
    }
  }
}
