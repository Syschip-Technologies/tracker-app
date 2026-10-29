import { createError } from 'h3';
import {
  claimEntitlementRefresh,
  claimWebhookInboxEvent,
  getBillingCustomerByAppUserId,
  getWebhookInboxEvent,
  listDueEntitlementRefreshUsers,
  listDueWebhookInboxEvents,
  markWebhookInboxIgnored,
  markWebhookInboxRetry,
  releaseEntitlementRefresh,
  saveBillingEntitlement
} from '~~/server/db/repositories/billing';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { fetchRevenueCatCustomerInfo, sandboxApprovalApplies } from '~~/server/utils/revenueCat';
import { sandboxPurchasesAllowed } from '~~/server/db/repositories/billingSandboxApprovals';
import { refreshAccountEntitlement } from '~~/server/utils/entitlements';

const KNOWN_EVENT_TYPES = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'CANCELLATION',
  'UNCANCELLATION',
  'NON_RENEWING_PURCHASE',
  'SUBSCRIPTION_PAUSED',
  'EXPIRATION',
  'BILLING_ISSUE',
  'PRODUCT_CHANGE',
  'TRANSFER',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT'
]);
let revenueCatCustomerFetcher: typeof fetchRevenueCatCustomerInfo = fetchRevenueCatCustomerInfo;

export function setRevenueCatCustomerFetcherForTesting(fetcher: typeof fetchRevenueCatCustomerInfo | null) {
  revenueCatCustomerFetcher = fetcher ?? fetchRevenueCatCustomerInfo;
}

function parseRelatedIds(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 50)
      : [];
  } catch {
    return [];
  }
}

function diagnosticCode(error: unknown) {
  const statusCode = Number((error as any)?.statusCode || 0);
  const message = String((error as any)?.statusMessage || (error as any)?.message || '');
  if (message.includes('product mapping')) return 'billing_product_mapping_unknown';
  if (statusCode === 429) return 'provider_rate_limited';
  if (statusCode >= 500) return 'provider_unavailable';
  return 'reconciliation_failed';
}

function parseEventFacts(row: Awaited<ReturnType<typeof getWebhookInboxEvent>>) {
  let metadata: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row?.metadataJson || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) metadata = parsed;
  } catch { /* malformed legacy metadata has no lifecycle hints */ }
  const stringFact = (key: string) => typeof metadata[key] === 'string' && metadata[key]
    ? String(metadata[key]).slice(0, 512)
    : null;
  return {
    transactionId: stringFact('transactionId'),
    originalTransactionId: stringFact('originalTransactionId'),
    periodType: stringFact('periodType'),
    cancelReason: stringFact('cancelReason'),
    providerEnvironment: metadata.providerEnvironment === 'SANDBOX' ? 'sandbox' as const
      : metadata.providerEnvironment === 'PRODUCTION' ? 'production' as const
        : null
  };
}

export async function processRevenueCatInboxEvent(id: string) {
  const config = getBillingConfig();
  const row = await getWebhookInboxEvent(id);
  if (!row) return { status: 'missing' as const };
  if (row.status === 'processed' || row.status === 'ignored') return { status: row.status } as const;
  if (row.provider !== 'revenuecat' || row.projectId !== config.revenueCat.projectId || row.environment !== config.environment) {
    return { status: 'foreign' as const };
  }

  const claim = await claimWebhookInboxEvent(id);
  if (!claim) return { status: 'pending' as const };
  if (!KNOWN_EVENT_TYPES.has(row.eventType)) {
    await markWebhookInboxIgnored(id, claim.token, 'unsupported_event_type');
    return { status: 'ignored' as const };
  }

  const relatedIds = Array.from(new Set([row.appUserId, ...parseRelatedIds(row.relatedAppUserIds)]
    .filter((value): value is string => Boolean(value))));
  const customers = (await Promise.all(
    relatedIds.map((appUserId) => getBillingCustomerByAppUserId(appUserId, row.environment))
  )).filter((customer): customer is NonNullable<typeof customer> => Boolean(customer));
  const mappedUsers = Array.from(new Map(customers.map((customer) => [customer.userId, customer])).values());
  const eventFacts = parseEventFacts(row);
  // A sandbox event on production only reconciles operator-approved accounts. Approval is checked
  // per mapped account, so it never spreads to aliases or transfer counterparts.
  const sandboxEvent = sandboxApprovalApplies(row.environment) && eventFacts.providerEnvironment === 'sandbox';
  const users = sandboxEvent
    ? (await Promise.all(mappedUsers.map(async customer =>
      await sandboxPurchasesAllowed(customer.userId, row.environment) ? customer : null)))
      .filter((customer): customer is NonNullable<typeof customer> => Boolean(customer))
    : mappedUsers;
  if (mappedUsers.length > 0 && users.length === 0) {
    await markWebhookInboxIgnored(id, claim.token, 'sandbox_unapproved');
    return { status: 'ignored' as const };
  }

  if (users.length === 0) {
    if (claim.row.attempts >= 5) {
      await markWebhookInboxIgnored(id, claim.token, 'unmapped_app_user');
      return { status: 'ignored' as const };
    }
    await markWebhookInboxRetry(id, claim.token, 'unmapped_app_user');
    return { status: 'pending' as const };
  }

  try {
    for (const [index, customer] of users.entries()) {
      const refreshLease = await claimEntitlementRefresh(customer.userId, { environment: row.environment });
      if (!refreshLease) throw createError({ statusCode: 503, statusMessage: 'Account reconciliation is already running' });
      try {
        const allowSandbox = await sandboxPurchasesAllowed(customer.userId, row.environment);
        const snapshot = await revenueCatCustomerFetcher(customer.appUserId, { allowSandbox });
        const saved = await saveBillingEntitlement(
          customer.userId,
          snapshot,
          refreshLease,
          {
            id,
            leaseToken: claim.token,
            eventTimestampAt: row.eventTimestampAt,
            eventType: row.eventType,
            productId: row.productId,
            finalizeInbox: index === users.length - 1,
            ...eventFacts
          }
        );
        if (!saved) throw createError({ statusCode: 503, statusMessage: 'A newer reconciliation superseded this event' });
      } catch (error) {
        await releaseEntitlementRefresh(refreshLease, customer.userId).catch(() => undefined);
        throw error;
      }
    }
  } catch (error) {
    await markWebhookInboxRetry(id, claim.token, diagnosticCode(error));
    return { status: 'pending' as const };
  }

  return { status: 'processed' as const };
}

export async function processDueRevenueCatInboxEvents(limit = 20) {
  const due = await listDueWebhookInboxEvents(limit);
  const results = await Promise.allSettled(due.map(({ id }) => processRevenueCatInboxEvent(id)));
  return {
    attempted: due.length,
    completed: results.filter((result) => result.status === 'fulfilled' && result.value.status === 'processed').length,
    failed: results.filter((result) => result.status === 'rejected').length
  };
}

export async function reconcileDueEntitlements(limit = 10) {
  const due = await listDueEntitlementRefreshUsers(limit);
  const results = await Promise.allSettled(due.map(({ userId }) => refreshAccountEntitlement(userId)));
  return {
    attempted: due.length,
    completed: results.filter(result => result.status === 'fulfilled').length,
    failed: results.filter(result => result.status === 'rejected').length
  };
}
