import { createError } from 'h3';
import { z } from 'zod';
import { disableCache } from '~~/server/utils/auth';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { getWebSubscription, listWebPayments, markWebRefundFailed, recordWebReversal } from '~~/server/db/repositories/webBilling';
import { refundPayment as cashfreeRefund } from '~~/server/utils/billing/providers/cashfree';
import { refundRazorpayPayment as razorpayRefund } from '~~/server/utils/billing/providers/razorpay';
import { WebProviderError } from '~~/server/utils/billing/providers/providerError';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

const Body = z.object({
  subscriptionId: z.string().regex(/^amd_[a-f0-9]{32}$/),
  /** Merchant payment id of the settled charge or authorisation. */
  paymentId: z.string().min(1).max(250),
  kind: z.enum(['refund', 'chargeback']),
  /** Defaults to the full payment. */
  amountMinor: z.number().int().positive().optional(),
  /** End access for the paid period (and stop renewal). Defaults to true for a full refund. */
  revoke: z.boolean().optional(),
  note: z.string().max(100).default('All My Days refund')
});

/** Operator-only refunds (under the published refund terms) and chargeback records. A refund is
 * recorded pending before it is sent to the provider, and access, RevenueCat and the customer
 * email follow only once a web sync reads the provider's confirmation. Repeating the request
 * re-sends the same refund id and the originally recorded amount, which the provider treats as one
 * refund (Cashfree refund id; Razorpay `X-Refund-Idempotency`). Chargebacks are recorded as reported.
 * Refunds made directly in a provider dashboard are not imported: record them here instead. */
export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  disableCache(event);
  const input = Body.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'));
  const subscription = await getWebSubscription(input.subscriptionId);
  if (!subscription || subscription.environment !== getBillingConfig().environment) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' });
  }
  const payments = await listWebPayments(subscription.id);
  const payment = payments
    .find(item => item.providerPaymentId === input.paymentId && (item.kind === 'auth' || item.kind === 'charge') && item.status === 'success');
  if (!payment) throw createError({ statusCode: 404, statusMessage: 'Settled payment not found' });
  const providerRefundId = `${payment.providerPaymentId}-${input.kind}`;
  const previous = input.kind === 'refund'
    ? payments.find(item => item.kind === 'refund' && item.providerPaymentId === providerRefundId) : undefined;
  // A retry must repeat the recorded amount: the provider de-duplicates on an identical request.
  const amountMinor = previous?.amountMinor ?? input.amountMinor ?? payment.amountMinor;
  if (amountMinor > payment.amountMinor) throw createError({ statusCode: 400, statusMessage: 'Amount exceeds the payment' });
  const revoke = input.revoke ?? amountMinor === payment.amountMinor;
  const providerName = subscription.provider === 'razorpay' ? 'Razorpay' : 'Cashfree';
  if (input.kind === 'refund') {
    if (previous && previous.status !== 'pending') {
      throw createError({ statusCode: 409, statusMessage: `This payment's refund is already ${previous.status}; resolve it in the ${providerName} dashboard` });
    }
    await recordWebReversal({ subscription, payment, providerRefundId, kind: 'refund', amountMinor, revoke, status: 'pending' });
    try {
      if (subscription.provider === 'razorpay') {
        await razorpayRefund(getBillingConfig().razorpay, { providerPaymentId: payment.providerPaymentId, refundId: providerRefundId, amountMinor });
      } else {
        await cashfreeRefund(getBillingConfig().cashfree, {
          subscriptionId: subscription.id, providerPaymentId: payment.providerPaymentId, refundId: providerRefundId, amountMinor, note: input.note
        });
      }
    } catch (error) {
      // Timeouts and duplicates may still have been accepted; the sync reads the provider's record.
      if (!(error instanceof WebProviderError) || error.retryable || /duplicate|already|idempot/i.test(error.code)) throw error;
      await markWebRefundFailed(subscription, providerRefundId);
      throw createError({ statusCode: 502, statusMessage: `${providerName} rejected the refund (${error.code})` });
    }
  } else {
    await recordWebReversal({ subscription, payment, providerRefundId, kind: 'chargeback', amountMinor, revoke, status: 'success' });
  }
  return { ok: true, revoke, refund: input.kind === 'refund' ? 'pending' : undefined, sync: await syncWebSubscription(subscription.id) };
});
