/** Refund bookkeeping for the T0053 gateway test (scripts/gateway-test-runner.ts), from Razorpay's
 * own payment and refund records. A payment is settled only when it can no longer be captured and
 * its processed refunds cover it; pending refunds still count as outstanding. */
import type { PaymentRefund, SubscriptionPayment } from './providers/razorpay';

export type RefundStanding =
  | { state: 'not_charged' }
  | { state: 'capturable' }
  | { state: 'settled' }
  | { state: 'processing'; pendingMinor: number }
  | { state: 'owed'; dueMinor: number; refundKey: string };

export function refundStanding(payment: Pick<SubscriptionPayment, 'id' | 'status' | 'amountMinor'>, refunds: PaymentRefund[]): RefundStanding {
  if (payment.status === 'authorized' || payment.status === 'created') return { state: 'capturable' };
  if (payment.status !== 'captured' && payment.status !== 'refunded') return { state: 'not_charged' };
  const sum = (status: string) => refunds.filter(refund => refund.status === status).reduce((total, refund) => total + refund.amountMinor, 0);
  const processed = sum('processed');
  const pending = sum('pending');
  if (processed >= payment.amountMinor) return { state: 'settled' };
  const due = payment.amountMinor - processed - pending;
  if (due <= 0) return { state: 'processing', pendingMinor: pending };
  // The key changes only after a refund Razorpay reports failed; an unclear answer is retried with
  // the same key and amount, and a refund it did create shows up as pending on the next read.
  return { state: 'owed', dueMinor: due, refundKey: `gwt-${payment.id}-${refunds.filter(refund => refund.status === 'failed').length}` };
}

/** A renewal tester's second charge is due 7 days after the first, and Razorpay retries a failed one
 * for up to 3 days: until then (plus a day's margin) `finish` leaves the subscription running.
 * Returns that time (epoch seconds) while it is still ahead, else null. */
export const GATEWAY_RENEWAL_WINDOW_SECONDS = 11 * 86400;
export function renewalDueUntil(subscription: { status: string; paidCount: number; createdAt: number; notes: Record<string, string> }, nowSeconds = Date.now() / 1000) {
  const until = subscription.createdAt + GATEWAY_RENEWAL_WINDOW_SECONDS;
  const awaiting = subscription.notes.cohort === 'renewal' && ['authenticated', 'active', 'pending', 'halted'].includes(subscription.status)
    && subscription.paidCount >= 1 && subscription.paidCount < 2;
  return awaiting && until > nowSeconds ? until : null;
}
