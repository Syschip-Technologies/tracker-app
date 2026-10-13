import { requireUserId } from '~~/server/utils/auth';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { startWebCheckout } from '~~/server/utils/billing/webCheckout';
import { webCheckoutRequestSchema } from '~~/lib/domain/webBilling';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  // Also keeps the small authorisation charge from being used to test stolen cards.
  await enforceBurstRateLimit(event, 'account', `web-checkout:${userId}`);
  const body = webCheckoutRequestSchema.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'));
  return await startWebCheckout(event, userId, body);
});
