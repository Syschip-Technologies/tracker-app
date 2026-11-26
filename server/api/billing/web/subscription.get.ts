import { requireUserId } from '~~/server/utils/auth';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { listWebSubscriptionsForUser } from '~~/server/db/repositories/webBilling';
import type { WebSubscriptionSummary } from '~~/lib/domain/webBilling';

/** The account's current (or most recent) web subscription, for Settings → Subscription. */
export default defineEventHandler(async (event): Promise<{ subscription: WebSubscriptionSummary | null }> => {
  const userId = await requireUserId(event);
  const rows = await listWebSubscriptionsForUser(userId, getBillingConfig().environment);
  const row = rows.find(item => ['active', 'grace', 'on_hold', 'checkout'].includes(item.state))
    ?? rows.find(item => item.state === 'expired') ?? null;
  if (!row) return { subscription: null };
  return {
    subscription: {
      id: row.id, state: row.state as WebSubscriptionSummary['state'], cadence: row.cadence as WebSubscriptionSummary['cadence'],
      currency: row.currency as WebSubscriptionSummary['currency'], amountMinor: row.amountMinor, autoRenew: row.autoRenew === 1,
      paidThroughAt: row.paidThroughAt, graceEndsAt: row.graceEndsAt,
      canCancel: ['active', 'grace', 'on_hold'].includes(row.state) && row.autoRenew === 1,
      // Razorpay retries a failing renewal for three days; replacing the card is offered only once
      // it has halted, so a renewal that may still pay is never cancelled (see webCheckout).
      canReplace: row.provider === 'razorpay'
        ? row.state === 'on_hold' || (row.state === 'grace' && String(row.mandateStatus).toLowerCase() === 'halted')
        : row.state === 'grace' || row.state === 'on_hold',
      paymentIssue: paymentIssue(row.provider, row.state, row.mandateStatus)
    }
  };
});

function paymentIssue(provider: string, state: string, mandateStatus: string | null): WebSubscriptionSummary['paymentIssue'] {
  if (provider === 'razorpay') {
    // Grace starts at paid-through while Razorpay is still charging; only its own status says it failed.
    const status = String(mandateStatus).toLowerCase();
    return status === 'halted' ? 'halted' : status === 'pending' ? 'retrying' : 'none';
  }
  return state === 'on_hold' ? 'halted' : state === 'grace' ? 'retrying' : 'none';
}
