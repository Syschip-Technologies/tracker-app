import { runtimeEnv } from '../runtimeEnv';

/** Transactional email templates. One shared layout; every template returns HTML and plain text.
 * Invariants: no journal content, media links or tokens beyond the single action link/code the
 * email exists to deliver; all interpolated values are escaped. */

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const APP_NAME = 'All My Days';

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[char]!);
}

interface LayoutParts {
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  /** Shown before the button when the email also carries a code; the code always comes first. */
  actionIntro?: string;
  code?: string;
  footnote?: string;
}

function layout(parts: LayoutParts): Pick<RenderedEmail, 'html' | 'text'> {
  const p = (text: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155">${escapeHtml(text)}</p>`;
  const button = parts.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(parts.action.url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#0f172a;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escapeHtml(parts.action.label)}</a></p>`
    : '';
  const code = parts.code
    ? `<p style="margin:24px 0;font-size:30px;font-weight:700;letter-spacing:6px;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${escapeHtml(parts.code)}</p>`
    : '';
  const footnote = parts.footnote ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#64748b">${escapeHtml(parts.footnote)}</p>` : '';
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f8fafc">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td>
<p style="margin:0 0 24px;font-size:13px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#64748b">${APP_NAME}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a">${escapeHtml(parts.heading)}</h1>
${parts.paragraphs.map(p).join('\n')}${code}${parts.actionIntro ? p(parts.actionIntro) : ''}${button}${footnote}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    parts.heading,
    '',
    ...parts.paragraphs.flatMap(paragraph => [paragraph, '']),
    ...(parts.code ? [parts.code, ''] : []),
    ...(parts.actionIntro ? [parts.actionIntro, ''] : []),
    ...(parts.action ? [`${parts.action.label}: ${parts.action.url}`, ''] : []),
    ...(parts.footnote ? [parts.footnote, ''] : []),
    `— ${APP_NAME}`
  ].join('\n');
  return { html, text };
}

const IGNORE = 'If you didn’t request this, you can ignore this email.';

/** Auth emails rendered from the Supabase Send Email Hook. */
export const authTemplates = {
  confirmSignup: (data: { url: string; code: string }): RenderedEmail => ({
    subject: `Confirm your email for ${APP_NAME}`,
    ...layout({
      heading: 'Confirm your email',
      paragraphs: ['Enter this code in the app to confirm your email address and finish creating your account.'],
      code: data.code,
      actionIntro: 'Or confirm with one tap:',
      action: { label: 'Confirm email', url: data.url },
      footnote: IGNORE
    })
  }),
  invite: (data: { url: string }): RenderedEmail => ({
    subject: `You’ve been invited to ${APP_NAME}`,
    ...layout({
      heading: 'You’re invited',
      paragraphs: ['Tap the button to accept the invitation and set up your account.'],
      action: { label: 'Accept invitation', url: data.url },
      footnote: IGNORE
    })
  }),
  /** One-time code (OTP sign-in and account-deletion verification). The app has no magic-link
   * sign-in, so no link is included. */
  verificationCode: (data: { code: string }): RenderedEmail => ({
    subject: `Your ${APP_NAME} verification code`,
    ...layout({
      heading: 'Your verification code',
      paragraphs: ['Enter this code in the app. It expires shortly.'],
      code: data.code,
      footnote: `${IGNORE} Never share this code with anyone.`
    })
  }),
  resetPassword: (data: { url: string }): RenderedEmail => ({
    subject: `Reset your ${APP_NAME} password`,
    ...layout({
      heading: 'Reset your password',
      paragraphs: ['Tap the button to choose a new password.'],
      action: { label: 'Reset password', url: data.url },
      footnote: `${IGNORE} Your password stays the same until you set a new one.`
    })
  }),
  confirmEmailChange: (data: { url: string; code: string; target: 'current' | 'new'; newEmail: string }): RenderedEmail => ({
    subject: `Confirm your email change for ${APP_NAME}`,
    ...layout({
      heading: 'Confirm your email change',
      paragraphs: [data.target === 'current'
        ? `Someone asked to change your account email to ${data.newEmail}. Confirm to approve the change.`
        : 'Confirm this address to use it for your account.'],
      action: { label: 'Confirm change', url: data.url },
      footnote: `Or enter this code in the app: ${data.code}. ${IGNORE}`
    })
  }),
  reauthentication: (data: { code: string }): RenderedEmail => ({
    subject: `Confirm it’s you — ${APP_NAME}`,
    ...layout({
      heading: 'Confirm it’s you',
      paragraphs: ['Enter this code to continue.'],
      code: data.code,
      footnote: `${IGNORE} Never share this code with anyone.`
    })
  }),
  securityNotice: (data: { message: string }): RenderedEmail => ({
    subject: `Security notice for your ${APP_NAME} account`,
    ...layout({
      heading: 'Account security notice',
      paragraphs: [data.message, 'If this was you, no action is needed.'],
      footnote: 'If this wasn’t you, reset your password right away and contact support by replying to this email.'
    })
  })
} as const;

const money = (data: Record<string, unknown>) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: String(data.currency || 'USD'), minimumFractionDigits: data.currency === 'INR' ? 0 : 2
}).format(Number(data.amountMinor || 0) / 100);
const day = (value: unknown) => new Date(String(value)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const settingsUrl = () => `${(runtimeEnv('NUXT_PUBLIC_WEB_ORIGIN') || 'https://allmydays.co').replace(/\/+$/, '')}/app`;
const MANAGE = 'You can stop renewal anytime in Settings → Plan.';

/** Queued (outbox) templates, keyed by the name producers store. Billing notices are low-noise:
 * monthly renewals send nothing (receipts live in billing history). */
export const queuedTemplates: Record<string, (data: Record<string, unknown>) => RenderedEmail> = {
  'billing.receipt': data => ({
    subject: data.first ? `Welcome to ${APP_NAME} Pro` : `Your ${APP_NAME} Pro renewal`,
    ...layout({
      heading: data.first ? 'Thanks for subscribing' : 'Your subscription renewed',
      paragraphs: [
        `We received ${money(data)} for ${APP_NAME} Pro (${data.cadence === 'annual' ? 'yearly' : 'monthly'}). It appears on your statement as ALLMYDAYS.`,
        data.renews ? `Your plan renews on ${day(data.periodEndsAt)}. ${MANAGE}` : `Pro is active until ${day(data.periodEndsAt)}.`
      ],
      action: { label: 'Open All My Days', url: settingsUrl() }
    })
  }),
  'billing.renewal_reminder': data => ({
    subject: `Your ${APP_NAME} Pro plan renews on ${day(data.renewsAt)}`,
    ...layout({
      heading: 'Your yearly plan renews soon',
      paragraphs: [`Your ${APP_NAME} Pro plan renews on ${day(data.renewsAt)} for ${money(data)}.`, MANAGE],
      action: { label: 'Manage your plan', url: settingsUrl() }
    })
  }),
  'billing.payment_failed': data => ({
    subject: `We couldn't renew your ${APP_NAME} Pro plan`,
    ...layout({
      heading: 'Your renewal payment failed',
      paragraphs: [`We'll retry automatically over the next few days. Pro stays active until ${day(data.graceEndsAt)}.`,
        'If your card has changed or expired, choose “Use a different card” in Settings → Plan.'],
      action: { label: 'Open Settings', url: settingsUrl() }
    })
  }),
  'billing.renewal_stopped': data => ({
    subject: `Your ${APP_NAME} Pro renewal is stopped`,
    ...layout({
      heading: 'Renewal stopped',
      paragraphs: [`You won't be charged again. Pro stays active until ${day(data.accessUntil)}, and everything you've saved stays yours.`]
    })
  }),
  'billing.refund': data => ({
    subject: `Your ${APP_NAME} refund`,
    ...layout({
      heading: 'Refund issued',
      paragraphs: [`We've refunded ${money(data)} to your original payment method. Banks can take 5–7 business days to show it.`]
    })
  })
};
