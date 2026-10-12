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
${parts.paragraphs.map(p).join('\n')}${button}${code}${footnote}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    parts.heading,
    '',
    ...parts.paragraphs.flatMap(paragraph => [paragraph, '']),
    ...(parts.action ? [`${parts.action.label}: ${parts.action.url}`, ''] : []),
    ...(parts.code ? [parts.code, ''] : []),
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
      paragraphs: ['Tap the button to confirm your email address and finish creating your account.'],
      action: { label: 'Confirm email', url: data.url },
      footnote: `Or enter this code in the app: ${data.code}. ${IGNORE}`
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

/** Queued (outbox) templates. T0041 adds billing templates here; each declares its data shape. */
export type QueuedTemplateName = never;
export const queuedTemplates: Record<string, (data: Record<string, unknown>) => RenderedEmail> = {};
