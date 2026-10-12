/** The one place that talks to the email provider (Cloudflare Email Service `EMAIL` binding).
 * Swapping providers (Resend/Postmark) only changes this file. */
export interface OutgoingEmail {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailTransport = (message: OutgoingEmail) => Promise<{ messageId: string }>;

export class EmailDeliveryError extends Error {
  constructor(readonly code: 'transport_unavailable' | 'provider_rejected' | 'provider_temporary', readonly retryable: boolean) {
    super(code);
  }
}

let testTransport: EmailTransport | null = null;

export function setEmailTransportForTesting(transport: EmailTransport | null) {
  testTransport = transport;
}

function binding(): { send(message: Record<string, unknown>): Promise<{ messageId: string }> } | null {
  const scope = globalThis as any;
  return scope.__env__?.EMAIL ?? scope.EMAIL ?? null;
}

export async function deliverEmail(message: OutgoingEmail): Promise<{ messageId: string }> {
  if (testTransport) return await testTransport(message);
  const email = binding();
  if (!email) {
    if (process.env.NODE_ENV === 'development') {
      // Local Nuxt dev has no Workers binding. Never log bodies: they hold one-time codes.
      console.info('[email] dev transport', { to: message.to, subject: message.subject });
      return { messageId: `dev-${Date.now()}` };
    }
    throw new EmailDeliveryError('transport_unavailable', true);
  }
  try {
    const result = await email.send({
      to: message.to,
      from: message.from,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      subject: message.subject,
      html: message.html,
      text: message.text
    });
    return { messageId: String(result?.messageId || '') };
  } catch (error) {
    // Provider error codes are not documented as a closed set; treat unknown as retryable.
    const code = String((error as { code?: unknown })?.code || '').toLowerCase();
    const rejected = /invalid|forbidden|unauthori|not_allowed|bad_request|recipient|sender/.test(code);
    throw new EmailDeliveryError(rejected ? 'provider_rejected' : 'provider_temporary', !rejected);
  }
}
