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
  /** Footer line saying why this address got the email. */
  reason: string;
}

const SUPPORT_EMAIL = 'operator-10@example.invalid';
const AUTH_REASON = `You’re receiving this because this email address was used with ${APP_NAME}.`;
const BILLING_REASON = `You’re receiving this because of your ${APP_NAME} Pro plan.`;
const webOrigin = () => (runtimeEnv('NUXT_PUBLIC_WEB_ORIGIN') || 'https://allmydays.co').replace(/\/+$/, '');

// App body font (Source Sans 3) where the client loads web fonts (Apple Mail, iOS Mail); Gmail and Outlook
// fall back to the system stack. The name uses the wordmark face, Varela Round, on the same terms.
// @import, not <link href>: the only href in an email is the action it exists for.
const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&family=Varela+Round&display=swap');`;
const BODY_FONT = `'Source Sans 3',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

/** Brand header: the mark as a versioned 2x PNG from design/brand/build_assets.py, served from our origin (add
 * a new version instead of replacing one: sent emails keep pointing at the old file), beside the name as live
 * text. The mark reads on light and dark; the text lets every client, including Gmail's forced dark mode,
 * recolour the name, and it still shows with images off. Gap 42% and cap height 46% of the 40px mark. */
function header() {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr>`
    + `<td style="vertical-align:middle;padding:0 17px 0 0"><img src="${webOrigin()}/email/mark-v1-2x.png" width="29" height="40" alt="" style="display:block;border:0;width:29px;height:40px"></td>`
    + `<td class="ink" style="vertical-align:middle;font-family:'Varela Round',${BODY_FONT};font-size:26px;line-height:1;color:#0f172b">${APP_NAME}</td>`
    + `</tr></table>`;
}

// Apple Mail and Outlook for Mac/iOS apply this; Gmail ignores the media query and inverts on its own.
const DARK_CSS = `@media (prefers-color-scheme: dark) {
.page { background:#020617 !important; }
.card { background:#0f172b !important; }
.ink { color:#f8fafc !important; }
.body { color:#cbd5e1 !important; }
.muted { color:#94a3b8 !important; }
}`;

function layout(parts: LayoutParts): Pick<RenderedEmail, 'html' | 'text'> {
  const p = (text: string) => `<p class="body" style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#334155">${escapeHtml(text)}</p>`;
  const button = parts.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(parts.action.url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#155dfc;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(parts.action.label)}</a></p>`
    : '';
  const code = parts.code
    ? `<p class="ink" style="margin:24px 0;font-size:30px;font-weight:700;letter-spacing:6px;color:#0f172b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${escapeHtml(parts.code)}</p>`
    : '';
  const footnote = parts.footnote ? `<p class="muted" style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#64748b">${escapeHtml(parts.footnote)}</p>` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>${FONT_IMPORT}
${DARK_CSS}</style></head>
<body class="page" style="margin:0;padding:0;background:#f8fafc">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 16px"><tr><td align="center">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px;font-family:${BODY_FONT}">
<tr><td>
${header()}
<h1 class="ink" style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172b">${escapeHtml(parts.heading)}</h1>
${parts.paragraphs.map(p).join('\n')}${code}${parts.actionIntro ? p(parts.actionIntro) : ''}${button}${footnote}
</td></tr></table>
<p class="muted" style="max-width:520px;margin:20px auto 0;font-family:${BODY_FONT};font-size:12px;line-height:1.6;color:#64748b">${escapeHtml(parts.reason)}<br>Questions? Write to ${SUPPORT_EMAIL}</p>
</td></tr></table></body></html>`;
  const text = [
    parts.heading,
    '',
    ...parts.paragraphs.flatMap(paragraph => [paragraph, '']),
    ...(parts.code ? [parts.code, ''] : []),
    ...(parts.actionIntro ? [parts.actionIntro, ''] : []),
    ...(parts.action ? [`${parts.action.label}: ${parts.action.url}`, ''] : []),
    ...(parts.footnote ? [parts.footnote, ''] : []),
    `— ${APP_NAME}`,
    '',
    parts.reason,
    `Questions? Write to ${SUPPORT_EMAIL}`
  ].join('\n');
  return { html, text };
}

const authLayout = (parts: Omit<LayoutParts, 'reason'>) => layout({ ...parts, reason: AUTH_REASON });
const billingLayout = (parts: Omit<LayoutParts, 'reason'>) => layout({ ...parts, reason: BILLING_REASON });

const IGNORE = 'If you didn’t request this, you can ignore this email.';

/** Auth emails rendered from the Supabase Send Email Hook. */
export const authTemplates = {
  confirmSignup: (data: { url: string; code: string }): RenderedEmail => ({
    subject: `Confirm your email for ${APP_NAME}`,
    ...authLayout({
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
    ...authLayout({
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
    ...authLayout({
      heading: 'Your verification code',
      paragraphs: ['Enter this code in the app. It expires shortly.'],
      code: data.code,
      footnote: `${IGNORE} Never share this code with anyone.`
    })
  }),
  resetPassword: (data: { url: string }): RenderedEmail => ({
    subject: `Reset your ${APP_NAME} password`,
    ...authLayout({
      heading: 'Reset your password',
      paragraphs: ['Tap the button to choose a new password.'],
      action: { label: 'Reset password', url: data.url },
      footnote: `${IGNORE} Your password stays the same until you set a new one.`
    })
  }),
  confirmEmailChange: (data: { url: string; code: string; target: 'current' | 'new'; newEmail: string }): RenderedEmail => ({
    subject: `Confirm your email change for ${APP_NAME}`,
    ...authLayout({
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
    ...authLayout({
      heading: 'Confirm it’s you',
      paragraphs: ['Enter this code to continue.'],
      code: data.code,
      footnote: `${IGNORE} Never share this code with anyone.`
    })
  }),
  securityNotice: (data: { message: string }): RenderedEmail => ({
    subject: `Security notice for your ${APP_NAME} account`,
    ...authLayout({
      heading: 'Account security notice',
      paragraphs: [data.message, 'If this was you, no action is needed.'],
      footnote: `If this wasn’t you, reset your password right away and write to ${SUPPORT_EMAIL}.`
    })
  })
} as const;

const PROVIDER_NAMES: Record<string, string> = { google: 'Google', apple: 'Apple' };

/** How the existing account signs in: email and password, Google/Apple, or both. */
function existingAccountSignIn(providers: unknown) {
  const list = Array.isArray(providers) ? providers.map(String) : [];
  const social = list.map(provider => PROVIDER_NAMES[provider]).filter((name): name is string => !!name);
  const password = list.includes('email') || !social.length;
  const socialText = social.map(name => `“Continue with ${name}”`).join(' or ');
  if (!social.length) return 'Sign in with this email and your password. If you’ve forgotten it, choose “Forgot password?” on the sign-in screen.';
  if (!password) return `Sign in with ${socialText}.`;
  return `Sign in with this email and your password, or with ${socialText}.`;
}

const money = (data: Record<string, unknown>) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: String(data.currency || 'USD'), minimumFractionDigits: data.currency === 'INR' ? 0 : 2
}).format(Number(data.amountMinor || 0) / 100);
const day = (value: unknown) => new Date(String(value)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const settingsUrl = () => `${webOrigin()}/app`;
const MANAGE = 'You can stop renewal anytime in Settings → Plan.';

/** Queued (outbox) templates, keyed by the name producers store. Billing notices are low-noise:
 * monthly renewals send nothing (receipts live in billing history). */
export const queuedTemplates: Record<string, (data: Record<string, unknown>) => RenderedEmail> = {
  // Sent when someone signs up with an address that already has a confirmed account (existingAccountNotice.ts).
  'account.signup_existing': data => ({
    subject: `You already have an ${APP_NAME} account`,
    ...authLayout({
      heading: 'You already have an account',
      paragraphs: [
        `Someone tried to sign up for ${APP_NAME} with this email address, which already has an account. Nothing new was created and your account is unchanged.`,
        existingAccountSignIn(data.providers)
      ],
      action: { label: 'Sign in', url: `${webOrigin()}/login` },
      footnote: 'If this wasn’t you, you can ignore this email.'
    })
  }),
  // Internal: to the operator mailbox, never a user (storageWatch.ts). Account ID and byte counts only.
  'operator.storage_near_limit': data => ({
    subject: `Storage watch: an account reached ${data.percent}% of ${data.allowanceGb} GB`,
    ...layout({
      heading: 'An account is close to its storage allowance',
      paragraphs: [
        `Account ${data.userId} stores ${data.storedGb} GB of media, ${data.percent}% of its ${data.allowanceGb} GB allowance.`,
        'Decision point for a larger storage plan (tickets/README.md, K32): consider contacting the user about imports, video and willingness to pay.'
      ],
      reason: `You’re receiving this because you operate ${APP_NAME}.`
    })
  }),
  'billing.receipt': data => ({
    subject: data.first ? `Welcome to ${APP_NAME} Pro` : `Your ${APP_NAME} Pro renewal`,
    ...billingLayout({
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
    ...billingLayout({
      heading: 'Your yearly plan renews soon',
      paragraphs: [`Your ${APP_NAME} Pro plan renews on ${day(data.renewsAt)} for ${money(data)}.`, MANAGE],
      action: { label: 'Manage your plan', url: settingsUrl() }
    })
  }),
  'billing.payment_failed': data => ({
    subject: `We couldn't renew your ${APP_NAME} Pro plan`,
    ...billingLayout({
      heading: 'Your renewal payment failed',
      paragraphs: [`We'll retry automatically over the next few days. Pro stays active until ${day(data.graceEndsAt)}.`,
        'If your card has changed or expired, choose “Use a different card” in Settings → Plan.'],
      action: { label: 'Open Settings', url: settingsUrl() }
    })
  }),
  'billing.renewal_stopped': data => ({
    subject: `Your ${APP_NAME} Pro renewal is stopped`,
    ...billingLayout({
      heading: 'Renewal stopped',
      paragraphs: [`You won't be charged again. Pro stays active until ${day(data.accessUntil)}, and everything you've saved stays yours.`]
    })
  }),
  // T0051: once, about a day before a free trial ends without a purchase (trialNotices.ts).
  'billing.trial_ending': data => ({
    subject: `Your ${APP_NAME} free trial ends ${day(data.endsAt)}`,
    ...billingLayout({
      heading: 'Your free trial ends soon',
      paragraphs: [
        `Your free trial of ${APP_NAME} Pro ends on ${day(data.endsAt)}. Nothing is charged automatically.`,
        'After that, everything you’ve saved stays yours to view and export. Adding or changing things needs Pro.'
      ],
      action: { label: 'Keep going with Pro', url: settingsUrl() }
    })
  }),
  'billing.refund': data => ({
    subject: `Your ${APP_NAME} refund`,
    ...billingLayout({
      heading: 'Refund issued',
      paragraphs: [`We've refunded ${money(data)} to your original payment method. Banks can take 5–7 business days to show it.`]
    })
  })
};
