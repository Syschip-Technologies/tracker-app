import { getBillingConfig } from '~~/server/utils/billingConfig';
import {
  claimRcCommands, claimWebSync, commitWebSync, finishRcCommand, getWebSubscription, listDueWebSyncs, listWebCustomerCleanups,
  listWebPayments, markWebCustomerCleaned, releaseWebSync, type WebSubscriptionRow
} from '~~/server/db/repositories/webBilling';
import { deriveWebLedger, type LedgerPayment, type LedgerSubscription, type ProviderSnapshot, type WebState } from './webLedger';
import { cancelMandate, CashfreeError, fetchSnapshot, raiseCharge, retryCharge } from './providers/cashfree';
import { postExternalPurchase, RevenueCatExternalError } from './revenueCatExternal';

/** One owner for web-subscription state changes. Webhooks, checkout returns, user actions and
 * the scheduler all call `syncWebSubscription`; it fetches authoritative provider state, derives
 * the ledger transition, commits it atomically and drains the RevenueCat queue. */

export type ProviderGateway = {
  fetchSnapshot: (subscriptionId: string, pendingRefundIds: string[]) => Promise<ProviderSnapshot | null>;
  cancel: (subscriptionId: string) => Promise<void>;
  charge: (subscriptionId: string, paymentId: string, amountMinor: number, scheduleDate: string) => Promise<void>;
  retryCharge: (subscriptionId: string, paymentId: string, attempt: number, scheduleDate: string) => Promise<void>;
};

let gatewayOverride: ProviderGateway | null = null;
export function setWebProviderGatewayForTesting(gateway: ProviderGateway | null) {
  gatewayOverride = gateway;
}

function gateway(provider: string): ProviderGateway {
  if (gatewayOverride) return gatewayOverride;
  const config = getBillingConfig().cashfree;
  if (provider !== 'cashfree') throw new Error(`unknown_web_provider:${provider}`);
  return {
    fetchSnapshot: (id, pendingRefundIds) => fetchSnapshot(config, id, pendingRefundIds),
    cancel: id => cancelMandate(config, id),
    charge: (id, paymentId, amountMinor, scheduleDate) => raiseCharge(config, { subscriptionId: id, paymentId, amountMinor, scheduleDate }),
    retryCharge: (id, paymentId, attempt, scheduleDate) => retryCharge(config, { subscriptionId: id, paymentId, attempt, scheduleDate })
  };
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
    let snapshot = options.skipProvider ? null : await provider.fetchSnapshot(row.id, pendingRefundIds);
    if (!options.skipProvider && !snapshot) {
      // The provider has no such subscription. That is only a safe "dead mandate" for a checkout
      // whose creation never completed; anything else is an inconsistency to retry, not to act on.
      // A concurrent creation can still be in flight, so a young row's 404 proves nothing.
      if (row.state !== 'checkout' || row.providerRef || Date.now() - Date.parse(row.createdAt) < 2 * 60_000) {
        throw new Error('provider_subscription_missing');
      }
      snapshot = { ref: '', status: 'NOT_FOUND', mandate: 'dead', firstChargeAt: null, instrumentCountry: null, payments: [] };
    }
    const result = deriveWebLedger(toLedger(row), existing, snapshot, {
      now: new Date(),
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
        else await provider.cancel(row.id);
      } catch (error) {
        // A permanent rejection must not block every later state change; the next sync re-derives
        // the action from fresh provider state. Transient failures abort and retry the whole sync.
        if (!(error instanceof CashfreeError) || error.retryable) throw error;
        console.error('[billing] web_action_rejected', { action: action.kind, code: error.code });
      }
    }
    committed = await commitWebSync(row, row.syncLeaseToken!, result);
    if (!committed) return 'conflict';
    if (result.commands.length) await processRcOutbox(5);
    return 'synced';
  } catch (error) {
    console.error('[billing] web_sync_failed', { code: (error as { code?: string })?.code ?? 'unexpected' });
    return 'deferred';
  } finally {
    if (!committed) await releaseWebSync(row.id, row.syncLeaseToken!, new Date(Date.now() + 5 * 60_000).toISOString()).catch(() => undefined);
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
