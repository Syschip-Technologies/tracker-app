import { getHeader, setResponseStatus } from 'h3';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { getEmailConfig } from '~~/server/utils/email/config';
import { buildHookEmails, hookPayloadSchema, UnsupportedHookAction, verifyHookSignature } from '~~/server/utils/email/supabaseHook';
import { deliverEmail, EmailDeliveryError } from '~~/server/utils/email/transport';

const MAX_HOOK_BYTES = 64 * 1024;

/** Supabase Auth "Send Email" hook: Supabase hands us the token, we render and send.
 * Synchronous on purpose: the user is waiting, and links/codes are never persisted. A failure
 * returns an error so Supabase reports it and the user can retry. */
export default defineEventHandler(async (event) => {
  const config = getEmailConfig();
  const fail = (status: number, message: string) => {
    setResponseStatus(event, status);
    return { error: { http_code: status, message } };
  };
  if (!config.enabled || !config.hookSecret || !config.fromAuth || !config.supabaseUrl) {
    return fail(503, 'Email delivery is not configured');
  }
  const raw = Buffer.from(await readBoundedRequestBytes(event, MAX_HOOK_BYTES, 'Payload too large')).toString('utf8');
  const signed = verifyHookSignature(raw, {
    id: getHeader(event, 'webhook-id'),
    timestamp: getHeader(event, 'webhook-timestamp'),
    signature: getHeader(event, 'webhook-signature')
  }, config.hookSecret);
  if (!signed) return fail(401, 'Invalid signature');

  let json: unknown;
  try { json = JSON.parse(raw); } catch { return fail(400, 'Invalid payload'); }
  const parsed = hookPayloadSchema.safeParse(json);
  if (!parsed.success) return fail(400, 'Invalid payload');

  try {
    for (const message of buildHookEmails(parsed.data, config)) await deliverEmail(message);
  } catch (error) {
    const code = error instanceof EmailDeliveryError || error instanceof UnsupportedHookAction ? error.message : 'unexpected';
    // Fixed diagnostic codes only; never log addresses, tokens or bodies.
    console.error('[email] auth_hook_failed', { action: parsed.data.email_data.email_action_type, code });
    return fail(error instanceof UnsupportedHookAction ? 400 : 503, 'Email could not be sent');
  }
  return {};
});
