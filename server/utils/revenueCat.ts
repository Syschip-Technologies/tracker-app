import crypto from 'node:crypto';
import { createError } from 'h3';
import { getBillingConfig, type BillingConfig } from './billingConfig';
import type { BillingCadence, BillingSource, SubscriptionLifecycleState } from '~~/lib/domain/billing';

export type ProviderEnvironment = 'sandbox' | 'production';
/** A source that sells products (granted Pro has none). */
type StoreSource = Exclude<BillingSource, 'multiple' | 'promotional'>;

export interface NormalizedSubscription {
  source: Exclude<BillingSource, 'multiple'>;
  /** Store environment of this purchase. The deployment `environment` stays the row namespace. */
  providerEnvironment: ProviderEnvironment;
  productId: string;
  /** Null for granted (promotional) Pro, which has no billing cadence. */
  cadence: BillingCadence | null;
  state: SubscriptionLifecycleState;
  currentPeriodEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  isActive: boolean;
  /** The latest period was charged (RevenueCat period_type is not a store free trial). Kept through expiry and
   * refund, unlike `state`, so a lapsed purchase still proves it was paid. Absent on grants and older rows. */
  paid?: boolean;
}

export interface NormalizedEntitlementSnapshot {
  isPro: boolean;
  plan: 'free' | 'pro';
  cadence: BillingCadence | null;
  source: BillingSource | null;
  status: SubscriptionLifecycleState;
  productId: string | null;
  subscriptions: NormalizedSubscription[];
  trialStartsAt: string | null;
  trialEndsAt: string | null;
  currentPeriodStartsAt: string | null;
  currentPeriodEndsAt: string | null;
  graceEndsAt: string | null;
  billingIssueAt: string | null;
  cancelAtPeriodEnd: boolean;
  lastVerifiedAt: string;
  verifiedProjectId: string;
}

const WEBHOOK_CLOCK_TOLERANCE_SECONDS = 5 * 60;
const REVENUECAT_RESPONSE_LIMIT_BYTES = 512 * 1024;
const REVENUECAT_TIMEOUT_MS = 10_000;

function parseSignatureHeader(header: string) {
  let timestamp: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === 't') timestamp = value;
    if (key === 'v1' && /^[a-f0-9]{64}$/i.test(value)) signatures.push(value.toLowerCase());
  }
  return { timestamp, signatures };
}

export function verifyWebhookSignature(
  rawBody: string | Buffer | Uint8Array,
  signatureHeader: string | null | undefined,
  signatureSecret: string,
  nowMs = Date.now()
): boolean {
  if (!signatureSecret || !signatureHeader) return false;
  const { timestamp, signatures } = parseSignatureHeader(signatureHeader);
  if (!timestamp || signatures.length === 0 || !/^\d+$/.test(timestamp)) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds)) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - timestampSeconds) > WEBHOOK_CLOCK_TOLERANCE_SECONDS) return false;

  const expected = crypto
    .createHmac('sha256', signatureSecret)
    .update(timestamp)
    .update('.')
    .update(rawBody)
    .digest();

  return signatures.some((candidate) => {
    const provided = Buffer.from(candidate, 'hex');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  });
}

function sourceForStore(store: unknown): StoreSource | null {
  const normalized = String(store || '').toLowerCase();
  if (normalized === 'app_store' || normalized === 'mac_app_store') return 'apple';
  if (normalized === 'play_store') return 'google';
  return null;
}

function configuredProduct(
  productId: string,
  source: StoreSource,
  config: BillingConfig,
  productPlanIdentifier?: unknown
): BillingCadence | null {
  const products = config.catalog.products[source];
  const basePlan = typeof productPlanIdentifier === 'string' ? productPlanIdentifier.trim() : '';
  const identifiers = new Set([
    productId,
    basePlan ? `${productId}:${basePlan}` : '',
    basePlan
  ].filter(Boolean));
  if (identifiers.has(products.monthly)) return 'monthly';
  if (identifiers.has(products.annual)) return 'annual';
  return null;
}

/** External Purchases (Razorpay web subscriptions via AMD) carry an undocumented store value; recognize them by
 * the External Source product ids instead. */
function sourceFor(store: unknown, productId: string, config: BillingConfig): StoreSource | null {
  const native = sourceForStore(store);
  if (native) return native;
  const web = config.catalog.products.web;
  return productId === web.monthly || productId === web.annual ? 'web' : null;
}

/**
 * Invariants: non-production deployments honour sandbox purchases only. Production honours
 * production purchases, plus sandbox purchases only when the caller resolved an operator approval
 * for that canonical account (`billing_sandbox_approvals`); the flag is never global or
 * client-supplied. Such access stays visible as `providerEnvironment: 'sandbox'` per subscription.
 */
export function sandboxApprovalApplies(environment: string) {
  return environment === 'production';
}

export function providerEnvironmentAdmitted(isSandbox: boolean, environment: string, allowSandbox: boolean) {
  if (!sandboxApprovalApplies(environment)) return isSandbox;
  return !isSandbox || allowSandbox;
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function laterIso(values: Array<string | null>): string | null {
  return values.filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
}

/** Reads persisted `subscriptions_json`. Rows written before `providerEnvironment` existed only
 * ever held the deployment's own store environment. */
export function parseStoredSubscriptions(value: string | null | undefined, environment: string): NormalizedSubscription[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const legacy: ProviderEnvironment = sandboxApprovalApplies(environment) ? 'production' : 'sandbox';
  return parsed
    .filter((item): item is NormalizedSubscription => Boolean(item) && typeof item === 'object')
    .map(item => ({
      ...item,
      providerEnvironment: item.providerEnvironment === 'sandbox' || item.providerEnvironment === 'production'
        ? item.providerEnvironment
        : legacy
    }));
}

/** Access is the union of admitted subscriptions; the primary is the latest-ending active one. */
export function summarizeSubscriptions(subscriptions: NormalizedSubscription[]) {
  const active = subscriptions.filter((subscription) => subscription.isActive);
  const sources = new Set(active.map((subscription) => subscription.source));
  const primary = [...active].sort((a, b) =>
    String(b.currentPeriodEndsAt).localeCompare(String(a.currentPeriodEndsAt))
  )[0] ?? subscriptions.find(subscription => subscription.state === 'refunded')
    ?? subscriptions[0]
    ?? null;
  return {
    isPro: active.length > 0,
    primary,
    source: (sources.size > 1 ? 'multiple' : primary?.source ?? null) as BillingSource | null,
    accessEndsAt: laterIso(active.map((subscription) => subscription.currentPeriodEndsAt)),
    cancelAtPeriodEnd: active.length > 0 && active.every((item) => item.cancelAtPeriodEnd)
  };
}

/** Pro granted in RevenueCat (dashboard or API: "promotional"), e.g. for app testers. It counts as
 * access only when it is a promotional product for the configured Pro entitlement
 * (`rc_promo_<entitlement>_<duration>`, and the customer has that entitlement), with a finite
 * expiry; a lifetime grant (no expiry) is not admitted. It has no cadence and never renews, so it
 * is never a purchase: no conversion or revenue analytics, no store to manage. Expiry or an early
 * revocation (RevenueCat removes it or moves its expiry) ends it; paid access from any other
 * source is unaffected because access is the union of admitted entries. */
function promotionalGrant(productId: string, facts: Record<string, any>, config: BillingConfig, hasEntitlement: boolean, nowMs: number): NormalizedSubscription | null {
  const pattern = new RegExp(`^rc_promo_${config.catalog.entitlementId.replace(/[^\w]/g, '')}_[a-z0-9_]+$`);
  if (!hasEntitlement || !pattern.test(productId)) return null;
  const expiresAt = validIso(facts?.expires_date);
  if (!expiresAt) return null;
  const revoked = Boolean(validIso(facts?.refunded_at));
  const active = !revoked && Date.parse(expiresAt) > nowMs;
  return {
    source: 'promotional',
    providerEnvironment: facts?.is_sandbox ? 'sandbox' : 'production',
    productId,
    cadence: null,
    state: revoked ? 'refunded' : active ? 'active' : 'expired',
    currentPeriodEndsAt: expiresAt,
    cancelAtPeriodEnd: true,
    isActive: active
  };
}

export function normalizeCustomerInfo(
  customerData: Record<string, any>,
  config: BillingConfig = getBillingConfig(),
  now = new Date(),
  options: { allowSandbox?: boolean } = {}
): NormalizedEntitlementSnapshot {
  const allowSandbox = options.allowSandbox === true;
  const subscriber = customerData?.subscriber;
  if (!subscriber || typeof subscriber !== 'object') {
    throw createError({ statusCode: 503, statusMessage: 'Billing provider returned an invalid customer record' });
  }

  const entitlement = subscriber.entitlements?.[config.catalog.entitlementId];
  const entitlementProductId = typeof entitlement?.product_identifier === 'string'
    ? entitlement.product_identifier
    : null;
  const subscriptions = subscriber.subscriptions && typeof subscriber.subscriptions === 'object'
    ? subscriber.subscriptions
    : {};
  const normalized: NormalizedSubscription[] = [];
  const nowMs = now.getTime();

  for (const [productId, facts] of Object.entries<Record<string, any>>(subscriptions)) {
    if (String(facts?.store || '').toLowerCase() === 'promotional') {
      if (!providerEnvironmentAdmitted(Boolean(facts?.is_sandbox), config.environment, allowSandbox)) continue;
      const grant = promotionalGrant(productId, facts, config, Boolean(entitlement), nowMs);
      if (grant) normalized.push(grant);
      continue;
    }
    const source = sourceFor(facts?.store, productId, config);
    const isSandbox = Boolean(facts?.is_sandbox);
    if (!source || !providerEnvironmentAdmitted(isSandbox, config.environment, allowSandbox)) continue;
    const cadence = configuredProduct(productId, source, config, facts?.product_plan_identifier);
    if (!cadence) continue;
    if (entitlementProductId && productId !== entitlementProductId && Object.keys(subscriptions).length === 1) continue;

    const expiresAt = validIso(facts?.expires_date);
    const graceEndsAt = validIso(facts?.grace_period_expires_date);
    const refundedAt = validIso(facts?.refunded_at);
    const unsubscribedAt = validIso(facts?.unsubscribe_detected_at);
    const billingIssueAt = validIso(facts?.billing_issues_detected_at);
    const expiryMs = expiresAt ? Date.parse(expiresAt) : 0;
    const graceMs = graceEndsAt ? Date.parse(graceEndsAt) : 0;
    const revoked = Boolean(refundedAt);
    const active = !revoked && Math.max(expiryMs, graceMs) > nowMs;
    let state: SubscriptionLifecycleState = 'expired';
    if (revoked) state = 'refunded';
    else if (active && graceMs > expiryMs && expiryMs <= nowMs) state = 'grace';
    else if (active && String(facts?.period_type || '').toLowerCase() === 'trial') state = 'trial';
    else if (active && billingIssueAt) state = 'billing_issue';
    else if (active && unsubscribedAt) state = 'canceled';
    else if (active) state = 'active';

    normalized.push({
      source,
      providerEnvironment: isSandbox ? 'sandbox' : 'production',
      productId,
      cadence,
      state,
      currentPeriodEndsAt: graceMs > expiryMs ? graceEndsAt : expiresAt,
      cancelAtPeriodEnd: Boolean(unsubscribedAt),
      isActive: active,
      paid: String(facts?.period_type || '').toLowerCase() !== 'trial'
    });
  }

  const entitlementAccessEndsAt = laterIso([validIso(entitlement?.expires_date), validIso(entitlement?.grace_period_expires_date)]);
  const entitlementFacts = entitlementProductId ? subscriptions[entitlementProductId] : null;
  // An active entitlement whose product we cannot map is a configuration error, not Free.
  const entitlementClaimsActiveAccess = Boolean(
    entitlementProductId
    && entitlementAccessEndsAt
    && Date.parse(entitlementAccessEndsAt) > nowMs
    && entitlementFacts
    && String(entitlementFacts.store || '').toLowerCase() !== 'promotional'
    && providerEnvironmentAdmitted(Boolean(entitlementFacts?.is_sandbox), config.environment, allowSandbox)
  );
  if (entitlementClaimsActiveAccess && !normalized.some(item => item.productId === entitlementProductId)) {
    throw createError({ statusCode: 503, statusMessage: 'Billing product mapping is not configured' });
  }
  const { isPro, primary, source, accessEndsAt, cancelAtPeriodEnd } = summarizeSubscriptions(normalized);
  // Entitlement-level dates describe RevenueCat's entitlement product; never borrow them from a
  // purchase this deployment did not admit (for example an unapproved sandbox purchase).
  const entitlementAdmitted = Boolean(entitlementProductId && normalized.some(item => item.productId === entitlementProductId));
  const entitlementDate = (value: unknown) => entitlementAdmitted ? validIso(value) : null;
  const entitlementPurchaseAt = entitlementDate(entitlement?.purchase_date);
  const entitlementExpiresAt = entitlementDate(entitlement?.expires_date);
  const entitlementGraceAt = entitlementDate(entitlement?.grace_period_expires_date);
  const entitlementBillingIssueAt = entitlementDate(entitlement?.billing_issues_detected_at);

  return {
    isPro,
    plan: isPro ? 'pro' : 'free',
    cadence: primary?.cadence ?? null,
    source,
    status: primary?.state ?? 'expired',
    productId: primary?.productId ?? null,
    subscriptions: normalized,
    trialStartsAt: primary?.state === 'trial' ? entitlementPurchaseAt : null,
    trialEndsAt: primary?.state === 'trial' ? entitlementExpiresAt : null,
    currentPeriodStartsAt: entitlementPurchaseAt,
    currentPeriodEndsAt: accessEndsAt,
    graceEndsAt: entitlementGraceAt,
    billingIssueAt: entitlementBillingIssueAt,
    cancelAtPeriodEnd,
    lastVerifiedAt: now.toISOString(),
    verifiedProjectId: config.revenueCat.projectId
  };
}

export async function fetchRevenueCatCustomerInfo(
  appUserId: string,
  options: { allowSandbox: boolean; fetchImpl?: typeof fetch; config?: BillingConfig }
): Promise<NormalizedEntitlementSnapshot> {
  const config = options.config ?? getBillingConfig();
  if (!config.revenueCat.secretKey || !config.revenueCat.projectId) {
    throw createError({ statusCode: 503, statusMessage: 'Billing verification is not configured' });
  }

  const response = await (options.fetchImpl ?? fetch)(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.revenueCat.secretKey}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(REVENUECAT_TIMEOUT_MS)
    }
  ).catch(() => {
    throw createError({ statusCode: 503, statusMessage: 'Billing verification is temporarily unavailable' });
  });

  if (response.status === 404) {
    return normalizeCustomerInfo({ subscriber: { entitlements: {}, subscriptions: {} } }, config, new Date(), options);
  }
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw createError({
      statusCode: retryable ? 503 : 502,
      statusMessage: retryable ? 'Billing verification is temporarily unavailable' : 'Billing verification failed'
    });
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > REVENUECAT_RESPONSE_LIMIT_BYTES) {
    throw createError({ statusCode: 503, statusMessage: 'Billing provider response exceeded the safety limit' });
  }
  const body = await response.text();
  if (Buffer.byteLength(body) > REVENUECAT_RESPONSE_LIMIT_BYTES) {
    throw createError({ statusCode: 503, statusMessage: 'Billing provider response exceeded the safety limit' });
  }
  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Billing provider returned invalid data' });
  }
  return normalizeCustomerInfo(parsed, config, new Date(), { allowSandbox: options.allowSandbox });
}

export async function deleteRevenueCatCustomer(
  appUserId: string,
  options: { fetchImpl?: typeof fetch; config?: BillingConfig } = {}
) {
  const config = options.config ?? getBillingConfig();
  if (!config.revenueCat.secretKey || !config.revenueCat.projectId) {
    throw new Error('revenuecat_delete_unconfigured');
  }
  const response = await (options.fetchImpl ?? fetch)(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${config.revenueCat.secretKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(REVENUECAT_TIMEOUT_MS)
    }
  ).catch(() => {
    throw new Error('revenuecat_delete_temporary');
  });
  if (response.status === 404 || response.ok) return;
  if (response.status === 429 || response.status >= 500) throw new Error('revenuecat_delete_temporary');
  throw new Error('revenuecat_delete_rejected');
}

export function assertRevenueCatDeletionConfigured() {
  const config = getBillingConfig();
  if (!config.revenueCat.secretKey || !config.revenueCat.projectId) {
    throw createError({ statusCode: 503, statusMessage: 'Account deletion billing cleanup is not configured' });
  }
}
