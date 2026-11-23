import { getBillingConfig, type WebCurrency } from '~~/server/utils/billingConfig';
import {
  claimRcCommands, claimWebSync, commitWebSync, finishRcCommand, getWebSubscription, listDueWebSyncs, listWebCustomerCleanups,
  listWebPayments, listWebSubscriptionsForUser, markWebCustomerCleaned, releaseWebSync, setWebProviderRef, type WebSubscriptionRow
} from '~~/server/db/repositories/webBilling';
import { deriveWebLedger, mandateFromStored, type LedgerPayment, type LedgerSubscription, type ProviderSnapshot, type WebState } from './webLedger';
import { cancelMandate, fetchSnapshot, raiseCharge, retryCharge } from './providers/cashfree';
import * as razorpay from './providers/razorpay';
import { WebProviderError } from './providers/providerError';
import { postExternalPurchase, RevenueCatExternalError } from './revenueCatExternal';

/** One owner for web-subscription state changes. Webhooks, checkout returns, user actions and
 * the scheduler all call `syncWebSubscription`; it fetches authoritative provider state, derives
 * the ledger transition, commits it atomically and drains the RevenueCat queue. */

export type ProviderGateway = {
  fetchSnapshot: (subscriptionId: string, pendingRefundIds: string[], row?: WebSubscriptionRow) => Promise<ProviderSnapshot | null>;
  cancel: (subscriptionId: string, row?: WebSubscriptionRow) => Promise<void>;
  charge: (subscriptionId: string, paymentId: string, amountMinor: number, scheduleDate: string) => Promise<void>;
  retryCharge: (subscriptionId: string, paymentId: string, attempt: number, scheduleDate: string) => Promise<void>;
};

let gatewayOverride: ProviderGateway | null = null;
export function setWebProviderGatewayForTesting(gateway: ProviderGateway | null) {
  gatewayOverride = gateway;
}

/** Who raises renewals for a provider's subscriptions (see webLedger). */
export function billingModeFor(provider: string) {
  return provider === 'razorpay' ? 'provider' as const : 'merchant' as const;
}

function gateway(provider: string): ProviderGateway {
  if (gatewayOverride) return gatewayOverride;
  if (provider === 'razorpay') return razorpayGateway();
  const config = getBillingConfig().cashfree;
  if (provider !== 'cashfree') throw new Error(`unknown_web_provider:${provider}`);
  return {
    fetchSnapshot: (id, pendingRefundIds) => fetchSnapshot(config, id, pendingRefundIds),
    cancel: id => cancelMandate(config, id),
    charge: (id, paymentId, amountMinor, scheduleDate) => raiseCharge(config, { subscriptionId: id, paymentId, amountMinor, scheduleDate }),
    retryCharge: (id, paymentId, attempt, scheduleDate) => retryCharge(config, { subscriptionId: id, paymentId, attempt, scheduleDate })
  };
}

/** The Razorpay `sub_` for a row: the stored binding, else the one recovered by `notes.amd_id`
 * after an ambiguous create (bound here, conditionally, so a repeated click resumes it). */
export async function resolveRazorpayRef(row: WebSubscriptionRow): Promise<string | null> {
  if (row.providerRef) return row.providerRef;
  const config = getBillingConfig().razorpay;
  const planId = config.plans[row.currency as WebCurrency]?.[row.cadence as 'monthly' | 'annual'];
  if (!planId) return null;
  const matches = await razorpay.findSubscriptionsByAmdId(config, row.id, planId, Math.floor(Date.parse(row.createdAt) / 1000) - 300);
  if (matches.length > 1) {
    console.error('[billing] razorpay_recovery_ambiguous', { matches: matches.length });
    throw new WebProviderError('razorpay_recovery_ambiguous', true);
  }
  if (!matches[0]) return null;
  await setWebProviderRef(row.id, matches[0]);
  const bound = await getWebSubscription(row.id);
  return bound?.providerRef ?? null;
}

function razorpayGateway(): ProviderGateway {
  const config = getBillingConfig().razorpay;
  const rowOrThrow = (row?: WebSubscriptionRow) => {
    if (!row) throw new Error('razorpay_gateway_needs_row');
    return row;
  };
  return {
    fetchSnapshot: async (_id, pendingRefundIds, maybeRow) => {
      const row = rowOrThrow(maybeRow);
      const ref = await resolveRazorpayRef(row);
      return await razorpay.fetchRazorpaySnapshot(config, ref, {
        pendingRefundIds,
        needsInstrument: !row.instrumentCountry,
        expected: { currency: row.currency, amountMinor: row.amountMinor }
      });
    },
    cancel: async (_id, maybeRow) => {
      const ref = await resolveRazorpayRef(rowOrThrow(maybeRow));
      if (ref) await razorpay.cancelSubscription(config, ref);
    },
    // Razorpay charges and retries on its own schedule; provider-billed ledgers never ask.
    charge: async () => { throw new WebProviderError('razorpay_merchant_charge_unsupported', false); },
    retryCharge: async () => { throw new WebProviderError('razorpay_merchant_charge_unsupported', false); }
  };
}

/** Asks the row's own provider to end its mandate (never another provider's adapter). */
export async function cancelProviderMandate(row: WebSubscriptionRow) {
  await gateway(row.provider).cancel(row.id, row);
}

/** True once none of the account's closed rows can still be charged. A row can close locally
 * (expired after a cancellation request, or abandoned by an older release on TTL alone) before its
 * provider confirms the cancellation; a new
 * mandate must not open until that confirmation, or the account could be billed twice. Each
 * lingering row is synced (which re-asks the provider to cancel and re-reads its status). */
export async function closedMandatesSettled(userId: string, environment: string) {
  const lingering = (rows: WebSubscriptionRow[]) => rows.filter(row => (row.state === 'expired' || row.state === 'abandoned')
    && (row.providerRef || row.mandateStatus) && mandateFromStored(row.provider, String(row.mandateStatus ?? '')) !== 'dead');
  let pending = lingering(await listWebSubscriptionsForUser(userId, environment));
  for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
    for (const row of pending) await syncWebSubscription(row.id);
    pending = lingering(await listWebSubscriptionsForUser(userId, environment));
  }
  if (pending.length) console.warn('[billing] web_mandate_not_closed', { subscription: pending[0]!.id });
  return pending.length === 0;
}

function toLedger(row: WebSubscriptionRow): LedgerSubscription {
  return {
    id: row.id, appUserId: row.appUserId, cadence: row.cadence as LedgerSubscription['cadence'], currency: row.currency,
    state: row.state as WebState, mandateStatus: row.mandateStatus, checkoutExpiresAt: row.checkoutExpiresAt,
    firstChargeAt: row.firstChargeAt, paidThroughAt: row.paidThroughAt, graceEndsAt: row.graceEndsAt,
    retriesInCycle: row.retriesInCycle, lastRetryAt: row.lastRetryAt, cancelRequestedAt: row.cancelRequestedAt,
    rcStatus: row.rcStatus, rcGivesAccess: row.rcGivesAccess, rcAutoRenew: row.rcAutoRenew,
    rcPeriodStartsAt: row.rcPeriodStartsAt, rcPeriodEndsAt: row.rcPeriodEndsAt, rcUpdatedAt: row.rcUpdatedAt
  };
}

function toLedgerPayment(row: Awaited<ReturnType<typeof listWebPayments>>[number]): LedgerPayment {
  return {
    providerPaymentId: row.providerPaymentId, providerReference: row.providerReference, kind: row.kind as LedgerPayment['kind'], status: row.status as LedgerPayment['status'],
    amountMinor: row.amountMinor, currency: row.currency, processedAt: row.processedAt, scheduleAt: row.scheduleAt,
    coversFrom: row.coversFrom, coversUntil: row.coversUntil, rcPosted: row.rcPosted
  };
}

export type SyncOutcome = 'synced' | 'busy' | 'missing' | 'conflict' | 'deferred';

export async function syncWebSubscription(id: string, options: { skipProvider?: boolean } = {}): Promise<SyncOutcome> {
  const config = getBillingConfig();
  const row = await claimWebSync(id);
  if (!row) return (await getWebSubscription(id)) ? 'busy' : 'missing';
  let committed = false;
  try {
    const provider = gateway(row.provider);
    const existing = (await listWebPayments(row.id)).map(toLedgerPayment);
    const pendingRefundIds = existing.filter(payment => payment.kind === 'refund' && payment.status === 'pending')
      .map(payment => payment.providerPaymentId);
    let snapshot = options.skipProvider ? null : await provider.fetchSnapshot(row.id, pendingRefundIds, row);
    if (!options.skipProvider && !snapshot) {
      // The provider has no such subscription. That is only a safe "dead mandate" for a checkout
      // whose creation never completed; anything else is an inconsistency to retry, not to act on.
      // A concurrent creation can still be in flight, so a young row's 404 proves nothing. Razorpay
      // rows are found by listing (`notes.amd_id`), which can lag, so they wait longer.
      const settleMs = row.provider === 'razorpay' ? 10 * 60_000 : 2 * 60_000;
      if (row.state !== 'checkout' || row.providerRef || Date.now() - Date.parse(row.createdAt) < settleMs) {
        throw new Error('provider_subscription_missing');
      }
      snapshot = { ref: '', status: 'NOT_FOUND', mandate: 'dead', firstChargeAt: null, instrumentCountry: null, payments: [] };
    }
    const billing = billingModeFor(row.provider);
    const result = deriveWebLedger(toLedger(row), existing, snapshot, {
      now: new Date(),
      billing,
      provider: row.provider,
      amountMinor: row.amountMinor,
      environment: config.environment === 'production' ? 'production' : 'sandbox',
      productId: config.catalog.products.web[row.cadence as 'monthly' | 'annual']
    });
    // Provider actions run before the commit: a failed action leaves the lease to expire and the
    // next sync re-derives and retries it, so an action is never recorded without being attempted.
    for (const action of result.actions) {
      try {
        if (action.kind === 'raise_charge') await provider.charge(row.id, action.paymentId, action.amountMinor, action.scheduleDate);
        else if (action.kind === 'retry_charge') await provider.retryCharge(row.id, action.paymentId, action.attempt, action.scheduleDate);
        else await provider.cancel(row.id, row);
      } catch (error) {
        // A permanent rejection must not block every later state change; the next sync re-derives
        // the action from fresh provider state. Transient failures abort and retry the whole sync.
        if (!(error instanceof WebProviderError) || error.retryable) throw error;
        console.error('[billing] web_action_rejected', { action: action.kind, code: error.code });
      }
    }
    committed = await commitWebSync(row, row.syncLeaseToken!, result);
    if (!committed) return 'conflict';
    reportForOperator(row, snapshot, result, billing);
    if (result.commands.length) await processRcOutbox(5);
    return 'synced';
  } catch (error) {
    console.error('[billing] web_sync_failed', { code: (error as { code?: string })?.code ?? 'unexpected' });
    return 'deferred';
  } finally {
    if (!committed) await releaseWebSync(row.id, row.syncLeaseToken!, new Date(Date.now() + 5 * 60_000).toISOString()).catch(() => undefined);
  }
}

/** Operator signals (fixed codes, no personal data) for cases a human reconciles. */
function reportForOperator(row: WebSubscriptionRow, snapshot: ProviderSnapshot | null, result: ReturnType<typeof deriveWebLedger>, billing: 'provider' | 'merchant') {
  // INR prices are for India; a foreign-issued instrument is flagged for review, never auto-refunded.
  if (row.currency === 'INR' && snapshot?.instrumentCountry === 'INTL' && row.instrumentCountry !== 'INTL') {
    console.warn('[billing] web_inr_foreign_instrument', { subscription: row.id });
  }
  // Provider-billed renewals normally settle within hours of paid-through; a day without a
  // payment or a provider failure report needs a look (webhook gap, provider incident).
  const paidThrough = result.patch.paidThroughAt ? Date.parse(result.patch.paidThroughAt) : null;
  if (billing === 'provider' && result.patch.state === 'grace' && paidThrough !== null
    && Date.now() > paidThrough + 24 * 60 * 60_000 && snapshot && !snapshot.renewalFailing) {
    console.warn('[billing] web_renewal_unpaid', { subscription: row.id });
  }
}

/** Scheduler entry: due polls (checkout confirmation, renewals, grace retries, expiries). */
export async function syncDueWebSubscriptions(limit = 10) {
  const config = getBillingConfig();
  for (const { id } of await listDueWebSyncs(config.environment, limit)) await syncWebSubscription(id);
}

/** Drains RevenueCat commands in per-subscription order, then refreshes the account's verified
 * entitlement so access follows RevenueCat (the single access authority). */
export async function processRcOutbox(limit = 20) {
  const config = getBillingConfig();
  const refreshed = new Set<string>();
  for (const command of await claimRcCommands(config.environment, limit)) {
    try {
      const { payload } = JSON.parse(command.payloadJson);
      await postExternalPurchase(config, payload);
      await finishRcCommand(command, command.leaseToken!, { kind: 'sent' });
      const subscription = await getWebSubscription(command.subscriptionId);
      if (subscription && !subscription.userId.startsWith('deleted:') && !refreshed.has(subscription.userId)) {
        refreshed.add(subscription.userId);
        const { refreshAccountEntitlement } = await import('~~/server/utils/entitlements');
        await refreshAccountEntitlement(subscription.userId).catch(() => undefined);
      }
    } catch (error) {
      const code = error instanceof RevenueCatExternalError ? error.code : 'unexpected';
      const retryable = !(error instanceof RevenueCatExternalError) || error.retryable;
      console.error('[billing] rc_external_failed', { code, kind: command.kind });
      await finishRcCommand(command, command.leaseToken!, retryable ? { kind: 'retry', code } : { kind: 'blocked', code });
    }
  }
}

/** Finishes account deletion for web subscribers: once the subscription has ended and RevenueCat
 * has every update, delete the RevenueCat customer that deletion had to keep. */
export async function cleanupDeletedWebCustomers(limit = 10) {
  const config = getBillingConfig();
  const { deleteRevenueCatCustomer } = await import('~~/server/utils/revenueCat');
  for (const appUserId of await listWebCustomerCleanups(config.environment, limit)) {
    await deleteRevenueCatCustomer(appUserId);
    await markWebCustomerCleaned(appUserId);
  }
}
