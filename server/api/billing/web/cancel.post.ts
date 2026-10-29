import { createError } from 'h3';
import { requireUserId } from '~~/server/utils/auth';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { requestWebCancel } from '~~/server/db/repositories/webBilling';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

/** Stops future renewals. No refund; access continues to the paid-through date. */
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'account', `web-cancel:${userId}`);
  const id = await requestWebCancel(userId, getBillingConfig().environment);
  if (!id) throw createError({ statusCode: 404, statusMessage: 'No web subscription to cancel' });
  // The intent is durable; if the provider is slow the scheduler finishes the cancellation.
  await syncWebSubscription(id);
  return { success: true };
});
