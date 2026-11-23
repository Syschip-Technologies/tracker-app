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
