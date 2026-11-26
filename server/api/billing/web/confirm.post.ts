import { createError } from 'h3';
import { z } from 'zod';
import { requireUserId } from '~~/server/utils/auth';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { getWebSubscription, requestWebSync } from '~~/server/db/repositories/webBilling';
import { verifyCheckoutSignature } from '~~/server/utils/billing/providers/razorpay';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

const Body = z.object({
  subscriptionId: z.string().regex(/^amd_[a-f0-9]{32}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/i)
});

/** Razorpay checkout's success callback. UX only: a valid signature (computed against the `sub_`
 * stored for this user's row, never one the browser names) makes the sync run now instead of
 * waiting for the webhook or scheduler. It never grants access itself. */
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'account', `web-confirm:${userId}`);
  const input = Body.parse(await readBoundedJsonBody(event, 2048, 'Request is too large'));
  const config = getBillingConfig();
  const row = await getWebSubscription(input.subscriptionId);
  if (!row || row.userId !== userId || row.environment !== config.environment || row.provider !== 'razorpay' || !row.providerRef) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' });
  }
  if (!verifyCheckoutSignature(input.paymentId, row.providerRef, input.signature, config.razorpay.keySecret)) {
    console.warn('[billing] razorpay_confirm_bad_signature');
    throw createError({ statusCode: 400, statusMessage: 'Payment could not be verified' });
  }
  await requestWebSync(row.id);
  return { sync: await syncWebSubscription(row.id) };
});
