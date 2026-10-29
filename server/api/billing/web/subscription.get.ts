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
      canCancel: ['active', 'grace', 'on_hold'].includes(row.state) && row.autoRenew === 1
    }
  };
});
