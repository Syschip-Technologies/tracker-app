import type { BillingCadence } from '~~/lib/domain/billing';
import { addCadence, addDays, minorToMajor, WEB_GRACE_DAYS, WEB_RENEWAL_LEAD_DAYS, WEB_RETRY_LIMIT, providerScheduleDate } from './webCatalog';

/** Pure web-billing ledger transition. Mandates are ON_DEMAND: the authorisation charge pays the
 * first period and this function decides when to raise each renewal (a day before the period
 * ends) and each retry, because Cashfree only accepts charge dates 2–14 days ahead. Every sync (webhook, checkout return, poll) fetches the
 * provider's authoritative state and runs this function, so duplicate and out-of-order provider
 * events cannot reorder state.
 * Invariants:
 * - paid access comes only from settled payments, never from mandate status alone;
 * - a payment's covered period is computed once and never moves, so RevenueCat period boundaries
 *   stay identical to the millisecond across later edits;
 * - RevenueCat commands are emitted in order with strictly increasing `updated_at`. */

export type MandateState = 'pending' | 'active' | 'on_hold' | 'paused' | 'dead';
export type WebState = 'checkout' | 'active' | 'grace' | 'on_hold' | 'expired' | 'abandoned';
export type PaymentKind = 'auth' | 'charge' | 'refund' | 'chargeback';
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'cancelled';

export interface ProviderPayment {
  providerPaymentId: string;
  providerReference?: string | null;
  kind: 'auth' | 'charge';
  status: PaymentStatus;
  amountMinor: number;
  currency: string;
  processedAt: string | null;
  scheduleAt: string | null;
}

export interface ProviderSnapshot {
  ref: string;
  status: string;
  mandate: MandateState;
  firstChargeAt: string | null;
  instrumentCountry: string | null;
  payments: ProviderPayment[];
  /** Provider status of refunds AMD requested and still holds as pending, by AMD's refund id;
   * `missing` when the provider has no such refund. */
  refunds?: Array<{ providerPaymentId: string; status: PaymentStatus | 'missing' }>;
}

export interface LedgerSubscription {
  id: string;
  appUserId: string;
  cadence: BillingCadence;
  currency: string;
  state: WebState;
  mandateStatus: string | null;
  checkoutExpiresAt: string | null;
  firstChargeAt: string | null;
  paidThroughAt: string | null;
  graceEndsAt: string | null;
  retriesInCycle: number;
  lastRetryAt: string | null;
  cancelRequestedAt: string | null;
  rcStatus: string | null;
  rcGivesAccess: number | null;
  rcAutoRenew: number | null;
  rcPeriodStartsAt: string | null;
  rcPeriodEndsAt: string | null;
  rcUpdatedAt: string | null;
}

export interface LedgerPayment {
  providerPaymentId: string;
  providerReference?: string | null;
  kind: PaymentKind;
  status: PaymentStatus;
  amountMinor: number;
  currency: string;
  processedAt: string | null;
  scheduleAt: string | null;
  coversFrom: string | null;
  coversUntil: string | null;
  /** 1 once queued to the RevenueCat outbox. */
  rcPosted: number;
}

export interface RcCommand {
  kind: 'period' | 'update' | 'payment';
  priority: 0 | 1;
  payload: { purchase: Record<string, unknown> | null; payment: Record<string, unknown> | null };
  /** Payments this command reports (already marked queued in the ledger). */
  paymentKeys: string[];
}

export type LedgerAction =
  | { kind: 'raise_charge'; paymentId: string; amountMinor: number; scheduleDate: string }
  | { kind: 'retry_charge'; paymentId: string; attempt: number; scheduleDate: string }
  | { kind: 'cancel_mandate'; reason: string };

export interface LedgerContext {
  now: Date;
  /** Price of one period in minor units (fixed for the life of the mandate). */
  amountMinor: number;
  environment: 'sandbox' | 'production';
  productId: string;
}

/** A customer email the commit queues through the email outbox (T0042). Keys make it once-only. */
export interface LedgerNotice {
  template: 'billing.receipt' | 'billing.payment_failed' | 'billing.renewal_stopped' | 'billing.renewal_reminder' | 'billing.refund';
  key: string;
  data: Record<string, string | number | boolean>;
}

export interface LedgerResult {
  patch: Partial<LedgerSubscription> & { state: WebState; autoRenew: number; nextSyncAt: string | null; instrumentCountry?: string | null };
  payments: LedgerPayment[];
  commands: RcCommand[];
  actions: LedgerAction[];
  notices: LedgerNotice[];
}

const RENEWAL_REMINDER_DAYS = 30;
const ON_HOLD_GIVE_UP_DAYS = 30;
const REFUND_CONFIRM_MS = 60 * 60_000;
const DAY = 24 * 60 * 60_000;
const paymentKey = (payment: Pick<LedgerPayment, 'providerPaymentId' | 'kind'>) => `${payment.kind}:${payment.providerPaymentId}`;
const iso = (ms: number) => new Date(ms).toISOString();
const ms = (value: string) => Date.parse(value);
const isPaidKind = (kind: PaymentKind) => kind === 'auth' || kind === 'charge';
/** Lifecycle can only move forward; a provider re-read never turns a settled payment back. */
const STATUS_RANK: Record<PaymentStatus, number> = { pending: 0, failed: 1, cancelled: 1, success: 2 };

export function deriveWebLedger(
  row: LedgerSubscription,
  existing: LedgerPayment[],
  snapshot: ProviderSnapshot | null,
  context: LedgerContext
): LedgerResult {
  const now = context.now.getTime();
  const byKey = new Map(existing.map(payment => [paymentKey(payment), { ...payment }]));
  const changed = new Set<string>();

  for (const incoming of snapshot?.payments ?? []) {
    if (incoming.amountMinor <= 0) continue; // a refunded ₹1/$ authorisation is not a paid period
    const key = paymentKey(incoming);
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, { ...incoming, coversFrom: null, coversUntil: null, rcPosted: 0 });
      changed.add(key);
    } else if (STATUS_RANK[incoming.status] > STATUS_RANK[current.status]
      || (incoming.processedAt && !current.processedAt)) {
      Object.assign(current, {
        status: STATUS_RANK[incoming.status] >= STATUS_RANK[current.status] ? incoming.status : current.status,
        processedAt: current.processedAt ?? incoming.processedAt,
        providerReference: current.providerReference ?? incoming.providerReference ?? null,
        scheduleAt: current.scheduleAt ?? incoming.scheduleAt
      });
      changed.add(key);
    }
  }

  // Refunds are recorded pending when requested; only the provider's confirmation settles them,
  // so access, RevenueCat and the customer email never follow an unconfirmed request.
  for (const refund of snapshot?.refunds ?? []) {
    const key = paymentKey({ providerPaymentId: refund.providerPaymentId, kind: 'refund' });
    const current = byKey.get(key);
    if (!current || current.status !== 'pending') continue;
    // A refund the provider never received (e.g. a timed-out request) fails once it is clearly not in flight.
    const status = refund.status === 'missing'
      ? (current.processedAt && now - ms(current.processedAt) > REFUND_CONFIRM_MS ? 'failed' : 'pending')
      : refund.status;
    if (status === 'pending') continue;
    current.status = status;
    changed.add(key);
  }

  const payments = [...byKey.values()];
  const revokedFrom = new Set(payments
    .filter(payment => (payment.kind === 'refund' || payment.kind === 'chargeback') && payment.status === 'success' && payment.coversFrom)
    .map(payment => payment.coversFrom!));

  // Assign covered periods once, in processing order, contiguous and never overlapping.
  const settled = payments.filter(payment => isPaidKind(payment.kind) && payment.status === 'success' && payment.processedAt)
    .sort((a, b) => ms(a.processedAt!) - ms(b.processedAt!));
  let previousUntil: number | null = null;
  for (const payment of settled) {
    if (!payment.coversFrom || !payment.coversUntil) {
      let from: number;
      if (payment.kind === 'auth' || previousUntil === null || ms(payment.processedAt!) > previousUntil + ON_HOLD_GIVE_UP_DAYS * DAY) {
        from = ms(payment.processedAt!);
      } else {
        // Renewals (raised a day early) and grace-period retries continue the previous period.
        from = previousUntil;
      }
      const until = ms(addCadence(iso(from), row.cadence));
      payment.coversFrom = iso(from);
      payment.coversUntil = iso(until);
      changed.add(paymentKey(payment));
    }
    previousUntil = Math.max(previousUntil ?? -Infinity, ms(payment.coversUntil!));
  }

  const effective = settled.filter(payment => !revokedFrom.has(payment.coversFrom!));
  const current = effective.reduce<LedgerPayment | null>((best, payment) =>
    !best || ms(payment.coversUntil!) > ms(best.coversUntil!) ? payment : best, null);
  const paidThrough = current ? ms(current.coversUntil!) : null;

  const mandate: MandateState = snapshot?.mandate ?? (row.mandateStatus ? mandateFromStored(row.mandateStatus) : 'pending');
  const autoRenew = mandate !== 'dead' && !row.cancelRequestedAt;
  const actions: LedgerAction[] = [];
  let state: WebState;
  let graceEndsAt: string | null = null;
  if (paidThrough === null) {
    if (revokedFrom.size) state = 'expired';
    else if (mandate === 'dead') state = 'abandoned';
    else {
      state = 'checkout';
      // An expired checkout is abandoned only once its mandate is confirmed dead, so a late
      // authorisation can never land on an abandoned row.
      if (row.checkoutExpiresAt && now > ms(row.checkoutExpiresAt)) actions.push({ kind: 'cancel_mandate', reason: 'checkout_expired' });
    }
  } else if (now < paidThrough) {
    state = 'active';
  } else if (autoRenew) {
    graceEndsAt = addDays(iso(paidThrough), WEB_GRACE_DAYS);
    if (now < ms(graceEndsAt)) state = 'grace';
    else if (now < ms(addDays(iso(paidThrough), ON_HOLD_GIVE_UP_DAYS))) state = 'on_hold';
    else {
      state = 'expired';
      actions.push({ kind: 'cancel_mandate', reason: 'renewal_abandoned' });
    }
  } else {
    state = 'expired';
  }

  // A recorded cancellation intent is durable: keep asking the provider until the mandate is dead.
  if (row.cancelRequestedAt && mandate !== 'dead' && !actions.some(action => action.kind === 'cancel_mandate')) {
    actions.push({ kind: 'cancel_mandate', reason: 'user_cancel' });
  }

  // Renewals and retries are raised by us. Payment ids are deterministic per cycle, so a repeated
  // sync re-raises the same id and the provider deduplicates it.
  const cycleBase = paidThrough === null ? null : `${row.id}-${iso(paidThrough).slice(0, 10).replace(/-/g, '')}`;
  const cycleCharges = cycleBase ? payments.filter(payment => payment.kind === 'charge' && payment.providerPaymentId.startsWith(cycleBase)) : [];
  const inFlight = cycleCharges.some(payment => payment.status === 'pending');
  const failedCharges = cycleCharges.filter(payment => payment.status === 'failed' || payment.status === 'cancelled');
  const advanced = paidThrough !== null && row.paidThroughAt !== null && paidThrough > ms(row.paidThroughAt);
  let retriesInCycle = advanced ? 0 : row.retriesInCycle;
  let lastRetryAt = advanced ? null : row.lastRetryAt;
  let raiseAt: number | null = null;
  if (autoRenew && paidThrough !== null && cycleBase && !inFlight && !actions.some(action => action.kind === 'cancel_mandate')) {
    const renewalDue = paidThrough - WEB_RENEWAL_LEAD_DAYS * DAY;
    if ((state === 'active' || state === 'grace') && !cycleCharges.length) {
      if (now >= renewalDue) {
        actions.push({ kind: 'raise_charge', paymentId: cycleBase, amountMinor: context.amountMinor,
          scheduleDate: providerScheduleDate(Math.max(paidThrough - DAY, now), now) });
      } else raiseAt = renewalDue;
    } else if ((state === 'active' || state === 'grace') && failedCharges.length && retriesInCycle < WEB_RETRY_LIMIT) {
      // An ON_HOLD mandate refuses fresh charges: retry the failed payment itself. An ACTIVE one
      // takes a fresh charge with its own deterministic id.
      retriesInCycle += 1;
      lastRetryAt = iso(now);
      const scheduleDate = providerScheduleDate(now, now);
      if (mandate === 'on_hold') {
        actions.push({ kind: 'retry_charge', paymentId: failedCharges[failedCharges.length - 1]!.providerPaymentId, attempt: retriesInCycle, scheduleDate });
      } else {
        actions.push({ kind: 'raise_charge', paymentId: `${cycleBase}-r${retriesInCycle}`, amountMinor: context.amountMinor, scheduleDate });
      }
    }
  }

  // RevenueCat commands: new periods first (each with its payment), then refunds, then one edit
  // of the current period when its status, access, end or renewal intent changed.
  let lastUpdated = row.rcUpdatedAt ? ms(row.rcUpdatedAt) : 0;
  const stamp = () => { lastUpdated = Math.max(now, lastUpdated + 1); return iso(lastUpdated); };
  const commands: RcCommand[] = [];
  const purchase = (fields: { start: string; end: string; status: string; givesAccess: boolean; autoRenew: boolean }) => ({
    object: 'external_subscription',
    customer_id: row.appUserId,
    source_subscription_identifier: row.id,
    source_product_identifier: context.productId,
    updated_at: stamp(),
    current_period_starts_at: fields.start,
    current_period_ends_at: fields.end,
    gives_access: fields.givesAccess,
    status: fields.status,
    environment: context.environment,
    auto_renewal_status: fields.autoRenew ? 'will_renew' : 'will_not_renew'
  });
  const paymentPayload = (payment: LedgerPayment, sign: 1 | -1) => ({
    object: 'external_subscription_payment',
    source_subscription_identifier: row.id,
    payment_identifier: `${payment.kind}:${payment.providerPaymentId}`,
    processed_at: payment.processedAt,
    amount_in_local_currency: { gross: sign * minorToMajor(payment.amountMinor), currency: payment.currency }
  });

  let rc = {
    start: row.rcPeriodStartsAt, end: row.rcPeriodEndsAt, status: row.rcStatus,
    givesAccess: row.rcGivesAccess, autoRenew: row.rcAutoRenew
  };
  for (const payment of settled.filter(item => !item.rcPosted && effective.includes(item))) {
    // Only the newest unposted period carries live status; older catch-up periods are history.
    commands.push({
      kind: 'period', priority: 0, paymentKeys: [paymentKey(payment)],
      payload: {
        purchase: purchase({ start: payment.coversFrom!, end: payment.coversUntil!, status: 'active', givesAccess: true, autoRenew: true }),
        payment: paymentPayload(payment, 1)
      }
    });
    rc = { start: payment.coversFrom!, end: payment.coversUntil!, status: 'active', givesAccess: 1, autoRenew: 1 };
    payment.rcPosted = 1; // queued: the outbox is durable and ordered, so never queue it twice
    changed.add(paymentKey(payment));
  }
  for (const refund of payments.filter(item => (item.kind === 'refund' || item.kind === 'chargeback') && item.status === 'success' && !item.rcPosted)) {
    commands.push({ kind: 'payment', priority: 1, paymentKeys: [paymentKey(refund)], payload: { purchase: null, payment: paymentPayload(refund, -1) } });
    refund.rcPosted = 1;
    changed.add(paymentKey(refund));
  }

  if (rc.start) {
    const rcCurrentRevoked = revokedFrom.has(rc.start);
    const desired = rcCurrentRevoked || state === 'expired' || state === 'abandoned'
      ? { status: 'expired', givesAccess: false, end: rc.end! }
      : state === 'grace' ? { status: 'in_grace_period', givesAccess: true, end: graceEndsAt! }
        : state === 'on_hold' ? { status: 'in_billing_retry', givesAccess: false, end: rc.end! }
          : { status: 'active', givesAccess: true, end: rc.end! };
    const desiredAutoRenew = autoRenew && !rcCurrentRevoked && state !== 'expired';
    if (desired.status !== rc.status || Number(desired.givesAccess) !== rc.givesAccess
      || desired.end !== rc.end || Number(desiredAutoRenew) !== rc.autoRenew) {
      // The period start never changes, so an edit always matches the stored period even when the end moves.
      commands.push({
        kind: 'update', priority: desired.givesAccess ? 0 : 1, paymentKeys: [],
        payload: { purchase: purchase({ start: rc.start, end: desired.end, status: desired.status, givesAccess: desired.givesAccess, autoRenew: desiredAutoRenew }), payment: null }
      });
      rc = { start: rc.start, end: desired.end, status: desired.status,
        givesAccess: Number(desired.givesAccess), autoRenew: Number(desiredAutoRenew) };
    }
  }

  // Low-noise notices: monthly renewals are silent (receipts stay in billing history).
  const notices: LedgerNotice[] = [];
  const money = (amountMinor: number, currency: string) => ({ amountMinor, currency });
  for (const command of commands.filter(item => item.kind === 'period')) {
    const key = command.paymentKeys[0]!;
    const payment = payments.find(item => paymentKey(item) === key)!;
    if (payment.kind === 'auth' || row.cadence === 'annual') {
      notices.push({ template: 'billing.receipt', key: `web:${row.id}:receipt:${key}`, data: {
        ...money(payment.amountMinor, payment.currency), cadence: row.cadence, first: payment.kind === 'auth',
        periodEndsAt: payment.coversUntil!, renews: autoRenew } });
    }
  }
  for (const command of commands.filter(item => item.kind === 'payment')) {
    const refund = payments.find(item => paymentKey(item) === command.paymentKeys[0])!;
    notices.push({ template: 'billing.refund', key: `web:${row.id}:refund:${paymentKey(refund)}`, data: money(refund.amountMinor, refund.currency) });
  }
  if (state === 'grace' && row.state !== 'grace' && graceEndsAt) {
    notices.push({ template: 'billing.payment_failed', key: `web:${row.id}:failed:${cycleBase}`, data: { graceEndsAt } });
  }
  if (row.cancelRequestedAt && state === 'active' && row.rcAutoRenew === 1 && rc.autoRenew === 0 && paidThrough !== null) {
    notices.push({ template: 'billing.renewal_stopped', key: `web:${row.id}:stopped`, data: { accessUntil: iso(paidThrough) } });
  }
  const reminderFrom = paidThrough === null ? null : ms(addDays(iso(paidThrough), -RENEWAL_REMINDER_DAYS));
  if (row.cadence === 'annual' && autoRenew && state === 'active' && reminderFrom !== null && now >= reminderFrom
    && now < paidThrough! - 15 * DAY) {
    notices.push({ template: 'billing.renewal_reminder', key: `web:${row.id}:reminder:${cycleBase}`, data: {
      ...money(context.amountMinor, row.currency), renewsAt: iso(paidThrough! - DAY) } });
  }

  const candidates: number[] = [];
  if (row.cadence === 'annual' && autoRenew && reminderFrom !== null && now < reminderFrom) candidates.push(reminderFrom);
  if (state === 'checkout') candidates.push(now + 5 * 60_000);
  if (state === 'active' && paidThrough !== null) candidates.push(raiseAt ?? paidThrough + 15 * 60_000, now + DAY);
  if (state === 'grace') candidates.push(ms(graceEndsAt!), now + 6 * 60 * 60_000);
  if (state === 'on_hold') candidates.push(now + DAY);
  if (payments.some(payment => payment.kind === 'refund' && payment.status === 'pending')) candidates.push(now + REFUND_CONFIRM_MS);
  // Keep confirming until the mandate is dead, so a failed cancel is retried rather than forgotten.
  if ((state === 'expired' || state === 'checkout') && mandate !== 'dead') candidates.push(now + (state === 'checkout' ? 5 * 60_000 : DAY));
  const nextSyncAt = candidates.length ? iso(Math.max(now + 60_000, Math.min(...candidates))) : null;

  return {
    patch: {
      state,
      autoRenew: Number(autoRenew),
      mandateStatus: snapshot?.status ?? row.mandateStatus,
      firstChargeAt: snapshot?.firstChargeAt ?? row.firstChargeAt,
      paidThroughAt: paidThrough === null ? null : iso(paidThrough),
      graceEndsAt,
      retriesInCycle,
      lastRetryAt,
      rcStatus: rc.status,
      rcGivesAccess: rc.givesAccess,
      rcAutoRenew: rc.autoRenew,
      rcPeriodStartsAt: rc.start,
      rcPeriodEndsAt: rc.end,
      rcUpdatedAt: lastUpdated ? iso(lastUpdated) : row.rcUpdatedAt,
      nextSyncAt,
      ...(snapshot?.instrumentCountry ? { instrumentCountry: snapshot.instrumentCountry } : {})
    },
    payments: payments.filter(payment => changed.has(paymentKey(payment))),
    commands,
    actions,
    notices
  };
}

function mandateFromStored(status: string): MandateState {
  return mandateFromCashfreeStatus(status);
}

/** Cashfree subscription status → provider-neutral mandate state. Kept here (not in the adapter)
 * only because the stored raw status needs re-mapping on syncs without a fresh snapshot. */
export function mandateFromCashfreeStatus(status: string): MandateState {
  switch (status.toUpperCase()) {
    case 'ACTIVE': return 'active';
    case 'ON_HOLD': return 'on_hold';
    case 'PAUSED': case 'CUSTOMER_PAUSED': return 'paused';
    case 'INITIALIZED': case 'BANK_APPROVAL_PENDING': return 'pending';
    default: return 'dead';
  }
}
