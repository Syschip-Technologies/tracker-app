import crypto from 'node:crypto';
import { useRuntimeConfig } from '#imports';
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport';
import { and, asc, eq, lte, or, sql } from 'drizzle-orm';
import { executeD1Batch, getDb } from '../client';
import {
  billingAccessProjection,
  billingAcquisitionOffers,
  billingCustomers,
  billingEntitlements,
  billingPlanLimits,
  billingRuntimeState,
  billingWebhookInbox,
  accountLifecycle
} from '../schema';
import { BILLING_POLICY_VERSION, PLAN_LIMITS, accessPlanSchema, type AccessPlan } from '~~/lib/domain/billing';
import { getAccountTrial } from './accountTrials';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import {
  parseStoredSubscriptions,
  sandboxApprovalApplies,
  summarizeSubscriptions,
  type NormalizedEntitlementSnapshot,
  type ProviderEnvironment
} from '~~/server/utils/revenueCat';
import { sanitizeAnalyticsProperties, type AnalyticsEventName } from '~~/lib/domain/analytics';

const ACCESS_PLANS = accessPlanSchema.options;

const nowIso = () => new Date().toISOString();
const NEVER_VERIFIED_AT = '1970-01-01T00:00:00.000Z';

/** The deployed `billing_entitlements.source` CHECK (migration 0029) accepts only these. Web
 * purchases ('web') are stored as NULL and read back from subscriptions_json, which records each
 * subscription's source (entitlements.ts), so no table rebuild is needed. */
const STORABLE_ENTITLEMENT_SOURCES = new Set(['apple', 'google', 'multiple']);
export function storedEntitlementSource(source: string | null | undefined) {
  return source && STORABLE_ENTITLEMENT_SOURCES.has(source) ? source : null;
}

export interface BillingCustomer {
  userId: string;
  environment: string;
  appUserId: string;
  accountCreatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function configuredEnvironment(environmentOverride?: string) {
  return environmentOverride || getBillingConfig().environment;
}

export async function syncBillingRuntimeProjection() {
  // Deployment-owned operation. User request paths must only read this
  // projection so local processes sharing preview D1 cannot change its policy.
  const config = getBillingConfig();
  const now = nowIso();
  const planStatement = (plan: AccessPlan) => {
    const limits = PLAN_LIMITS[plan];
    return {
      sql: `INSERT INTO billing_plan_limits
        (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(plan) DO UPDATE SET policy_version=excluded.policy_version,
          max_active_habits=excluded.max_active_habits, max_story_items=excluded.max_story_items,
          max_storage_bytes=excluded.max_storage_bytes, updated_at=excluded.updated_at
        WHERE billing_plan_limits.policy_version IS NOT excluded.policy_version
          OR billing_plan_limits.max_active_habits IS NOT excluded.max_active_habits
          OR billing_plan_limits.max_story_items IS NOT excluded.max_story_items
          OR billing_plan_limits.max_storage_bytes IS NOT excluded.max_storage_bytes`,
      params: [plan, BILLING_POLICY_VERSION, limits.maxActiveHabits, limits.maxStoryItems, limits.maxStorageBytes, now, now]
    };
  };

  await executeD1Batch([
    ...ACCESS_PLANS.map(planStatement),
    {
      sql: `INSERT INTO billing_runtime_state
        (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
        VALUES (1, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET environment=excluded.environment, policy_version=excluded.policy_version,
          quota_enforcement_enabled=excluded.quota_enforcement_enabled,
          reminder_dispatch_enabled=excluded.reminder_dispatch_enabled, updated_at=excluded.updated_at
        WHERE billing_runtime_state.environment IS NOT excluded.environment
          OR billing_runtime_state.policy_version IS NOT excluded.policy_version
          OR billing_runtime_state.quota_enforcement_enabled IS NOT excluded.quota_enforcement_enabled
          OR billing_runtime_state.reminder_dispatch_enabled IS NOT excluded.reminder_dispatch_enabled`,
      params: [
        config.environment,
        BILLING_POLICY_VERSION,
        config.quotaEnforcementEnabled ? 1 : 0,
        config.reminders.enabled ? 1 : 0,
        now
      ]
    }
  ]);
}

export async function getOrCreateBillingCustomer(
  userId: string,
  environmentOverride?: string,
  accountCreatedAt?: string | null
): Promise<BillingCustomer> {
  const db = getDb();
  const environment = configuredEnvironment(environmentOverride);
  const where = and(eq(billingCustomers.userId, userId), eq(billingCustomers.environment, environment));
  const existing = await db.select().from(billingCustomers).where(where).get();
  if (existing) return existing as BillingCustomer;

  const now = nowIso();
  try {
    await db.insert(billingCustomers).values({
      userId,
      environment,
      appUserId: crypto.randomUUID(),
      accountCreatedAt: accountCreatedAt ?? null,
      createdAt: now,
      updatedAt: now
    }).run();
  } catch (error) {
    const raced = await db.select().from(billingCustomers).where(where).get();
    if (!raced) throw error;
    return raced as BillingCustomer;
  }
  return (await db.select().from(billingCustomers).where(where).get()) as BillingCustomer;
}

export async function getBillingCustomerByAppUserId(appUserId: string, environmentOverride?: string) {
  const environment = configuredEnvironment(environmentOverride);
  const row = await getDb().select().from(billingCustomers).where(and(
    eq(billingCustomers.environment, environment),
    eq(billingCustomers.appUserId, appUserId)
  )).get();
  return (row as BillingCustomer | undefined) ?? null;
}

export async function getBillingEntitlement(userId: string, environmentOverride?: string) {
  const environment = configuredEnvironment(environmentOverride);
  return await getDb().select().from(billingEntitlements).where(and(
    eq(billingEntitlements.userId, userId),
    eq(billingEntitlements.environment, environment)
  )).get() ?? null;
}

export async function claimClientBillingRefresh(userId: string, minimumIntervalMs = 2_000) {
  const environment = configuredEnvironment();
  await ensureEntitlementRow(userId, environment);
  const now = nowIso();
  const cutoff = new Date(Date.now() - minimumIntervalMs).toISOString();
  const claimed = await getDb().update(billingEntitlements).set({ lastClientRefreshAt: now, updatedAt: now })
    .where(and(eq(billingEntitlements.userId, userId), eq(billingEntitlements.environment, environment),
      or(sql`${billingEntitlements.lastClientRefreshAt} IS NULL`, lte(billingEntitlements.lastClientRefreshAt, cutoff))))
    .returning({ claimedAt: billingEntitlements.lastClientRefreshAt }).get();
  return Boolean(claimed?.claimedAt);
}

async function ensureEntitlementRow(userId: string, environment: string) {
  const config = getBillingConfig();
  const now = nowIso();
  await getDb().insert(billingEntitlements).values({
    userId,
    environment,
    isPro: 0,
    plan: 'free',
    status: 'expired',
    subscriptionsJson: '[]',
    lastVerifiedAt: NEVER_VERIFIED_AT,
    verifiedProjectId: config.revenueCat.projectId || 'unconfigured',
    createdAt: now,
    updatedAt: now
  }).onConflictDoNothing({ target: [billingEntitlements.environment, billingEntitlements.userId] }).run();
}

export interface EntitlementRefreshLease {
  token: string;
  generation: number;
  environment: string;
}

export interface BillingWebhookFacts {
  id: string;
  leaseToken: string;
  eventTimestampAt: string;
  eventType: string;
  productId?: string | null;
  transactionId?: string | null;
  originalTransactionId?: string | null;
  periodType?: string | null;
  cancelReason?: string | null;
  /** Store environment of the webhook event; null for legacy rows (deployment environment). */
  providerEnvironment?: ProviderEnvironment | null;
  finalizeInbox?: boolean;
}

type LifecycleEvent = { name: string; dedupeIdentity: string };

function laterTimestamp(left: string | null | undefined, right: string | null | undefined) {
  if (!left) return right ?? null;
  if (!right) return left;
  return left >= right ? left : right;
}

function deriveLifecycleEvents(
  userId: string,
  snapshot: NormalizedEntitlementSnapshot,
  previous: Awaited<ReturnType<typeof getBillingEntitlement>>,
  inbox: BillingWebhookFacts
) {
  const identity = inbox.originalTransactionId || inbox.transactionId || inbox.id;
  const historical = Boolean(previous?.lastEventAt && inbox.eventTimestampAt < previous.lastEventAt);
  const trialEvidence = inbox.periodType?.toUpperCase() === 'TRIAL'
    || (inbox.eventType === 'INITIAL_PURCHASE' && snapshot.status === 'trial');
  const trialEverStartedAt = previous?.trialEverStartedAt || snapshot.trialStartsAt
    || (trialEvidence ? inbox.eventTimestampAt : null);
  let trialConvertedAt = previous?.trialConvertedAt ?? null;
  let lastBillingIssueAt = laterTimestamp(previous?.lastBillingIssueAt, snapshot.billingIssueAt);
  let lastBillingRecoveryAt = previous?.lastBillingRecoveryAt ?? null;
  let lastRenewalEventAt = previous?.lastRenewalEventAt ?? null;
  const events: LifecycleEvent[] = [];
  const add = (name: string, suffix = identity) => events.push({
    name,
    dedupeIdentity: `billing:${userId}:${name}:${suffix}`
  });

  if (trialEvidence && !previous?.trialEverStartedAt) add('billing_trial_started');

  if (inbox.eventType === 'RENEWAL') {
    lastRenewalEventAt = laterTimestamp(lastRenewalEventAt, inbox.eventTimestampAt);
    if (!historical && trialEverStartedAt && !trialConvertedAt && inbox.eventTimestampAt >= trialEverStartedAt) {
      add('billing_trial_converted');
      trialConvertedAt = inbox.eventTimestampAt;
    } else if (!historical && lastBillingIssueAt
      && (!lastBillingRecoveryAt || lastBillingIssueAt > lastBillingRecoveryAt)
      && inbox.eventTimestampAt >= lastBillingIssueAt) {
      add('billing_renewal_recovered', inbox.transactionId || inbox.id);
      lastBillingRecoveryAt = inbox.eventTimestampAt;
    } else if (!historical) add('billing_renewed', inbox.transactionId || identity);
  } else if (trialEvidence && !trialConvertedAt && previous?.lastRenewalEventAt
    && previous.lastRenewalEventAt > inbox.eventTimestampAt) {
    // A delayed initial-trial webhook may arrive after the renewal refresh/event.
    add('billing_trial_converted');
    trialConvertedAt = previous.lastRenewalEventAt;
  } else if (!historical) {
    if (inbox.eventType === 'BILLING_ISSUE') {
      lastBillingIssueAt = laterTimestamp(lastBillingIssueAt, inbox.eventTimestampAt);
      add('billing_renewal_failed', inbox.transactionId || inbox.id);
    } else if (inbox.eventType === 'CANCELLATION'
      && (snapshot.status === 'refunded' || snapshot.status === 'revoked'
        || inbox.cancelReason?.toUpperCase() === 'CUSTOMER_SUPPORT')) {
      add('billing_refunded_or_revoked', inbox.transactionId || inbox.id);
    } else {
      const mapping: Record<string, string> = {
        INITIAL_PURCHASE: 'billing_verified_purchase',
        CANCELLATION: 'billing_cancellation_requested',
        UNCANCELLATION: 'billing_cancellation_reversed',
        EXPIRATION: 'billing_entitlement_expired',
        PRODUCT_CHANGE: 'billing_product_changed',
        TRANSFER: 'billing_subscription_transfer',
        SUBSCRIPTION_EXTENDED: 'billing_subscription_extended'
      };
      const name = mapping[inbox.eventType];
      if (name) add(name, inbox.transactionId || identity);
    }
  }

  return { events, trialEvidence, trialConvertedAt, lastBillingIssueAt, lastBillingRecoveryAt, lastRenewalEventAt };
}

export async function claimEntitlementRefresh(
  userId: string,
  options: { leaseMs?: number; environment?: string } = {}
): Promise<EntitlementRefreshLease | null> {
  const environment = configuredEnvironment(options.environment);
  await ensureEntitlementRow(userId, environment);
  const token = crypto.randomUUID();
  const now = nowIso();
  const leaseExpiresAt = new Date(Date.now() + (options.leaseMs ?? 30_000)).toISOString();
  await getDb().update(billingEntitlements).set({
    refreshLeaseToken: token,
    refreshLeaseExpiresAt: leaseExpiresAt,
    refreshGeneration: sql`${billingEntitlements.refreshGeneration} + 1`,
    updatedAt: now
  }).where(and(
    eq(billingEntitlements.userId, userId),
    eq(billingEntitlements.environment, environment),
    sql`(${billingEntitlements.refreshLeaseToken} IS NULL OR ${billingEntitlements.refreshLeaseExpiresAt} <= ${now})`
  )).run();

  const row = await getBillingEntitlement(userId, environment);
  if (!row || row.refreshLeaseToken !== token) return null;
  return { token, generation: row.refreshGeneration, environment };
}

/**
 * Buying Pro uses up the free trial (owner, 2026-12-01). The paid periods a verified snapshot proves, judged per
 * subscription: not a grant; a charged period (refunded implies a charge; a store free trial, active or lapsed, is
 * not); and an environment that counts here (sandbox purchases count on staging and in tests, never on production,
 * where approved sandbox testers are not conversions). `until` is the latest such period end (a trial that started
 * after it is untouched); `current` when one of them gives access now. Null when there is none.
 */
export function trialConsumingEvidence(subscriptions: NormalizedEntitlementSnapshot['subscriptions'], environment: string) {
  const paid = subscriptions.filter(item => item.source !== 'promotional'
    && (item.providerEnvironment === 'production' || environment !== 'production')
    && Boolean(item.currentPeriodEndsAt)
    && (item.state === 'refunded' || (item.state !== 'trial' && (item.paid ?? item.isActive))));
  if (!paid.length) return null;
  const until = paid.map(item => item.currentPeriodEndsAt!).sort().at(-1)!;
  return { until, current: paid.some(item => item.isActive) };
}

/** Recomputes the quota projection from the entitlement row committed under `token`. */
function accessProjectionStatement(userId: string, environment: string, generation: number, token: string, now: string) {
  return {
    sql: `INSERT INTO billing_access_projection
      (user_id, environment, plan, valid_until, entitlement_generation, policy_version, media_accounting_state, updated_at)
      SELECT user_id, environment,
        CASE WHEN is_pro=1 AND current_period_ends_at > ? THEN 'pro' ELSE 'free' END,
        CASE WHEN is_pro=1 THEN current_period_ends_at ELSE NULL END,
        refresh_generation, ?,
        COALESCE((SELECT media_accounting_state FROM billing_access_projection WHERE user_id=?), 'pending'), ?
      FROM billing_entitlements WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?
      ON CONFLICT(user_id) DO UPDATE SET environment=excluded.environment, plan=excluded.plan,
        valid_until=excluded.valid_until, entitlement_generation=excluded.entitlement_generation,
        policy_version=excluded.policy_version, updated_at=excluded.updated_at`,
    params: [now, BILLING_POLICY_VERSION, userId, now, environment, userId, generation, token]
  };
}

export async function saveBillingEntitlement(
  userId: string,
  snapshot: NormalizedEntitlementSnapshot,
  lease: EntitlementRefreshLease,
  inbox?: BillingWebhookFacts | null
) {
  const now = nowIso();
  const [previous, offerTouch, accountTrial] = await Promise.all([
    getBillingEntitlement(userId, lease.environment),
    getAcquisitionOffer(userId),
    getAccountTrial(userId, lease.environment)
  ]);
  // A purchase is attributed to when it was bought, not when its webhook was generated: client verification can
  // end the trial (above) before RevenueCat sends the webhook.
  const purchaseAttributionAt = inbox?.eventType === 'INITIAL_PURCHASE' && snapshot.currentPeriodStartsAt
    && snapshot.currentPeriodStartsAt <= inbox.eventTimestampAt ? snapshot.currentPeriodStartsAt : null;
  // T0051: was this purchase made during the free trial, and on which day of it?
  const trialFacts = (at: string) => {
    if (!accountTrial || at < accountTrial.startsAt) return { in_trial: false };
    const inTrial = at < accountTrial.endsAt;
    return { in_trial: inTrial, trial_day: inTrial ? Math.floor((Date.parse(at) - Date.parse(accountTrial.startsAt)) / 86_400_000) : null };
  };
  const touchAt = offerTouch?.lastContextualTouchAt ?? offerTouch?.shownAt ?? null;
  const attributed = Boolean(touchAt && Date.parse(touchAt) >= Date.now() - 7 * 24 * 60 * 60_000);
  const committedLeaseToken = `committed:${lease.token}`;
  // Approved sandbox access on production is real access but never revenue, conversion or trial
  // history: no lifecycle analytics, history timestamps or acquisition conversion. Conservative
  // for an approved account that also holds a production purchase while sandbox is primary.
  const sandboxApplies = sandboxApprovalApplies(lease.environment);
  const primarySubscription = snapshot.subscriptions.find(item => item.productId === snapshot.productId);
  const sandboxFacts = sandboxApplies && (inbox?.providerEnvironment === 'sandbox'
    || primarySubscription?.providerEnvironment === 'sandbox');
  const lifecycle = inbox && !sandboxFacts ? deriveLifecycleEvents(userId, snapshot, previous, inbox) : null;
  const historyTrialStartsAt = sandboxFacts ? null : snapshot.trialStartsAt;
  const historyBillingIssueAt = sandboxFacts ? null : lifecycle?.lastBillingIssueAt ?? snapshot.billingIssueAt;
  const historyEventAt = sandboxFacts ? null : inbox?.eventTimestampAt ?? null;
  const statements = [
    {
      sql: `UPDATE billing_entitlements SET is_pro=?, plan=?, cadence=?, source=?, status=?, product_id=?,
        subscriptions_json=?, trial_starts_at=?, trial_ends_at=?,
        trial_ever_started_at=COALESCE(trial_ever_started_at, ?, ?), trial_converted_at=COALESCE(trial_converted_at, ?),
        current_period_starts_at=?, current_period_ends_at=?, grace_ends_at=?, billing_issue_at=?,
        last_billing_issue_at=CASE WHEN ? IS NULL THEN last_billing_issue_at
          WHEN last_billing_issue_at IS NULL OR last_billing_issue_at < ? THEN ? ELSE last_billing_issue_at END,
        last_billing_recovery_at=CASE WHEN ? IS NULL THEN last_billing_recovery_at
          WHEN last_billing_recovery_at IS NULL OR last_billing_recovery_at < ? THEN ? ELSE last_billing_recovery_at END,
        last_renewal_event_at=CASE WHEN ? IS NULL THEN last_renewal_event_at
          WHEN last_renewal_event_at IS NULL OR last_renewal_event_at < ? THEN ? ELSE last_renewal_event_at END,
        cancel_at_period_end=?, pending_sync=0, last_verified_at=?,
        verified_project_id=?, last_event_at=CASE
          WHEN ? IS NULL THEN last_event_at
          WHEN last_event_at IS NULL OR last_event_at < ? THEN ?
          ELSE last_event_at
        END, refresh_lease_token=?,
        refresh_lease_expires_at=NULL, updated_at=?
        WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?`,
      params: [
        snapshot.isPro ? 1 : 0,
        snapshot.plan,
        snapshot.cadence,
        storedEntitlementSource(snapshot.source),
        snapshot.status,
        snapshot.productId,
        JSON.stringify(snapshot.subscriptions),
        snapshot.trialStartsAt,
        snapshot.trialEndsAt,
        historyTrialStartsAt,
        lifecycle?.trialEvidence ? inbox?.eventTimestampAt ?? null : null,
        lifecycle?.trialConvertedAt ?? null,
        snapshot.currentPeriodStartsAt,
        snapshot.currentPeriodEndsAt,
        snapshot.graceEndsAt,
        snapshot.billingIssueAt,
        historyBillingIssueAt,
        historyBillingIssueAt,
        historyBillingIssueAt,
        lifecycle?.lastBillingRecoveryAt ?? null,
        lifecycle?.lastBillingRecoveryAt ?? null,
        lifecycle?.lastBillingRecoveryAt ?? null,
        lifecycle?.lastRenewalEventAt ?? null,
        lifecycle?.lastRenewalEventAt ?? null,
        lifecycle?.lastRenewalEventAt ?? null,
        snapshot.cancelAtPeriodEnd ? 1 : 0,
        snapshot.lastVerifiedAt,
        snapshot.verifiedProjectId,
        historyEventAt,
        historyEventAt,
        historyEventAt,
        committedLeaseToken,
        now,
        lease.environment,
        userId,
        lease.generation,
        lease.token
      ]
    },
    accessProjectionStatement(userId, lease.environment, lease.generation, committedLeaseToken, now)
  ];
  // Buying Pro uses up the free trial (owner, 2026-12-01; see trialConsumingEvidence). Decided inside this guarded
  // batch, so a trial row created concurrently is still ended. A paying account with no trial row yet gets one that
  // has already ended (insert-or-ignore, like ensureAccountTrial, so either write order ends the same), and a later
  // first visit cannot start a fresh trial. Ends only ever move earlier; the end is stamped as recorded because it
  // is a purchase, not an unpaid trial end.
  const evidence = trialConsumingEvidence(snapshot.subscriptions, lease.environment);
  if (evidence) {
    const committed = `EXISTS (SELECT 1 FROM billing_entitlements
      WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?)`;
    const committedParams = [lease.environment, userId, lease.generation, committedLeaseToken];
    if (evidence.current) {
      statements.push({
        // 'signup' only satisfies the source CHECK: this trial never ran.
        sql: `INSERT OR IGNORE INTO account_trials (user_id, environment, starts_at, ends_at, source, ended_recorded_at, created_at)
          SELECT ?, ?, ?, ?, 'signup', ?, ? WHERE ${committed}
            AND NOT EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=? AND state!='active')`,
        params: [userId, lease.environment, new Date(Date.parse(now) - 1).toISOString(), now, now, now, ...committedParams, userId]
      });
    }
    statements.push({
      sql: `UPDATE account_trials SET ends_at=?, ended_recorded_at=COALESCE(ended_recorded_at, ?)
        WHERE user_id=? AND environment=? AND ends_at > ? AND starts_at < ? AND starts_at < ? AND ${committed}`,
      params: [now, now, userId, lease.environment, now, now, evidence.until, ...committedParams]
    });
  }
  if (inbox) {
    const analyticsRuntime = useRuntimeConfig();
    const analyticsEnabled = analyticsRuntime.public.analytics?.enabled && analyticsRuntime.public.posthog?.publicKey;
    for (const event of analyticsEnabled ? lifecycle?.events ?? [] : []) {
      statements.push({
        sql: `INSERT OR IGNORE INTO billing_analytics_outbox
          (id, user_id, environment, event_name, dedupe_key, properties_json, status, attempts, next_attempt_at, occurred_at, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM billing_entitlements
            WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?
          ) AND EXISTS (
            SELECT 1 FROM analytics_consent consent JOIN account_lifecycle lifecycle ON lifecycle.user_id=consent.user_id
            WHERE consent.user_id=? AND consent.state='allowed' AND lifecycle.state='active'
              AND ?>=COALESCE((SELECT observed_from_at FROM account_analytics_measurement WHERE user_id=consent.user_id),consent.decided_at)
          )`,
        params: [
          crypto.randomUUID(),
          userId,
          lease.environment,
          event.name,
          event.dedupeIdentity,
          JSON.stringify(sanitizeAnalyticsProperties(event.name as AnalyticsEventName, { provider: snapshot.source, cadence: snapshot.cadence, product_id: inbox.productId ?? snapshot.productId,
            platform: snapshot.source,
            attributed_touch_at: attributed ? touchAt : null,
            attributed_resource: attributed ? offerTouch?.lastContextualResource ?? null : null,
            ...trialFacts(purchaseAttributionAt ?? inbox.eventTimestampAt) }, analyticsPolicyFromRuntime(analyticsRuntime))),
          now,
          inbox.eventTimestampAt,
          now,
          now,
          lease.environment,
          userId,
          lease.generation,
          committedLeaseToken,
          userId,
          inbox.eventTimestampAt
        ]
      });
    }
    if (!sandboxFacts && snapshot.isPro && ['INITIAL_PURCHASE', 'RENEWAL'].includes(inbox.eventType)) {
      statements.push({
        sql: `UPDATE billing_acquisition_offers SET converted_at=COALESCE(converted_at, ?), updated_at=?
          WHERE environment=? AND user_id=? AND converted_at IS NULL`,
        params: [now, now, lease.environment, userId]
      });
    }
    if (inbox.finalizeInbox !== false) {
      statements.push({
        sql: `UPDATE billing_webhook_inbox SET status='processed', processed_at=?, lease_token=NULL,
          lease_expires_at=NULL, diagnostic_code=NULL, updated_at=? WHERE id=? AND lease_token=?
          AND EXISTS (
            SELECT 1 FROM billing_entitlements
            WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?
          )`,
        params: [
          now,
          now,
          inbox.id,
          inbox.leaseToken,
          lease.environment,
          userId,
          lease.generation,
          committedLeaseToken
        ]
      });
    }
  }
  statements.push({
    sql: `UPDATE billing_entitlements SET refresh_lease_token=NULL, updated_at=?
      WHERE environment=? AND user_id=? AND refresh_generation=? AND refresh_lease_token=?`,
    params: [now, lease.environment, userId, lease.generation, committedLeaseToken]
  });
  await executeD1Batch(statements);
  const saved = await getBillingEntitlement(userId, lease.environment);
  return Boolean(saved && saved.refreshGeneration === lease.generation && saved.lastVerifiedAt === snapshot.lastVerifiedAt);
}

/**
 * Withdraws an account's sandbox approval and, in the same batch, removes sandbox subscriptions
 * from its persisted entitlement and access projection, keeping independently valid production
 * subscriptions. Bumping the refresh generation and replacing the lease token makes any refresh
 * or webhook writer that resolved the old approval fail its guarded save. Returns false only when
 * repeated concurrent claims prevented the recompute (the approval is already gone; retry).
 */
export async function revokeSandboxApproval(userId: string, environmentOverride?: string) {
  const environment = configuredEnvironment(environmentOverride);
  const deleteApproval = {
    sql: 'DELETE FROM billing_sandbox_approvals WHERE environment=? AND user_id=?',
    params: [environment, userId]
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = await getBillingEntitlement(userId, environment);
    if (!row) {
      await executeD1Batch([deleteApproval]);
      return true;
    }
    const now = nowIso();
    const marker = `revoked:${crypto.randomUUID()}`;
    const subscriptions = parseStoredSubscriptions(row.subscriptionsJson, environment)
      .filter(item => item.providerEnvironment !== 'sandbox');
    const { isPro, primary, source, accessEndsAt, cancelAtPeriodEnd } = summarizeSubscriptions(subscriptions);
    // Entitlement-level dates only still apply when the same product remains primary.
    const keep = <T>(value: T) => primary && primary.productId === row.productId ? value : null;
    await executeD1Batch([
      deleteApproval,
      {
        sql: `UPDATE billing_entitlements SET is_pro=?, plan=?, cadence=?, source=?, status=?, product_id=?,
          subscriptions_json=?, trial_starts_at=?, trial_ends_at=?, current_period_starts_at=?, current_period_ends_at=?,
          grace_ends_at=?, billing_issue_at=?, cancel_at_period_end=?, refresh_generation=refresh_generation+1,
          refresh_lease_token=?, refresh_lease_expires_at=?, updated_at=?
          WHERE environment=? AND user_id=? AND refresh_generation=?`,
        params: [
          isPro ? 1 : 0, isPro ? 'pro' : 'free', primary?.cadence ?? null, storedEntitlementSource(source), primary?.state ?? 'expired',
          primary?.productId ?? null, JSON.stringify(subscriptions), keep(row.trialStartsAt), keep(row.trialEndsAt),
          keep(row.currentPeriodStartsAt), accessEndsAt, keep(row.graceEndsAt), keep(row.billingIssueAt),
          cancelAtPeriodEnd ? 1 : 0, marker, new Date(Date.now() + 30_000).toISOString(), now,
          environment, userId, row.refreshGeneration
        ]
      },
      accessProjectionStatement(userId, environment, row.refreshGeneration + 1, marker, now)
    ]);
    const applied = (await getBillingEntitlement(userId, environment))?.refreshLeaseToken === marker;
    // Release the marker lease; if this is lost, the 30 s lease expiry releases it.
    await getDb().update(billingEntitlements).set({ refreshLeaseToken: null, refreshLeaseExpiresAt: null, updatedAt: now })
      .where(and(eq(billingEntitlements.environment, environment), eq(billingEntitlements.userId, userId),
        eq(billingEntitlements.refreshLeaseToken, marker))).run();
    if (applied) return true;
  }
  return false;
}

export async function releaseEntitlementRefresh(lease: EntitlementRefreshLease, userId: string) {
  await getDb().update(billingEntitlements).set({
    refreshLeaseToken: null,
    refreshLeaseExpiresAt: null,
    updatedAt: nowIso()
  }).where(and(
    eq(billingEntitlements.environment, lease.environment),
    eq(billingEntitlements.userId, userId),
    eq(billingEntitlements.refreshGeneration, lease.generation),
    eq(billingEntitlements.refreshLeaseToken, lease.token)
  )).run();
}

export interface WebhookInboxInput {
  provider: 'revenuecat';
  projectId: string;
  environment: string;
  eventId: string;
  eventType: string;
  eventTimestampAt: string;
  appUserId: string | null;
  relatedAppUserIds: string[];
  userId: string | null;
  productId: string | null;
  metadata: Record<string, string | number | boolean | null>;
}

export async function insertWebhookInboxEvent(event: WebhookInboxInput) {
  const db = getDb();
  const id = `${event.provider}:${event.projectId}:${event.environment}:${event.eventId}`;
  const now = nowIso();
  await db.insert(billingWebhookInbox).values({
    id,
    provider: event.provider,
    projectId: event.projectId,
    environment: event.environment,
    eventId: event.eventId,
    eventType: event.eventType,
    eventTimestampAt: event.eventTimestampAt,
    appUserId: event.appUserId,
    relatedAppUserIds: JSON.stringify(event.relatedAppUserIds),
    userId: event.userId,
    productId: event.productId,
    metadataJson: JSON.stringify(event.metadata),
    status: 'pending',
    attempts: 0,
    nextAttemptAt: now,
    createdAt: now,
    updatedAt: now
  }).onConflictDoNothing({ target: [billingWebhookInbox.provider, billingWebhookInbox.projectId, billingWebhookInbox.environment, billingWebhookInbox.eventId] }).run();
  const row = await db.select().from(billingWebhookInbox).where(eq(billingWebhookInbox.id, id)).get();
  return { id, status: row?.status ?? 'pending', duplicate: row?.createdAt !== now };
}

export async function insertActiveMappedWebhookInboxEvent(event: Omit<WebhookInboxInput, 'userId'>) {
  const db = getDb();
  const id = `${event.provider}:${event.projectId}:${event.environment}:${event.eventId}`;
  const now = nowIso();
  const receivedIds = [...new Set([event.appUserId, ...event.relatedAppUserIds]
    .filter((value): value is string => Boolean(value)))];
  if (!receivedIds.length) return null;
  const receivedIdsJson = JSON.stringify(receivedIds);
  const metadataJson = JSON.stringify(event.metadata);
  // Resolve and sanitize provider identities inside the INSERT statement. This
  // is atomic with the lifecycle check, so deletion acceptance cannot interleave
  // after a lookup and leave a new personal webhook row behind.
  await (db as any).run(sql`WITH active_identities AS (
      SELECT customer.user_id,customer.app_user_id
      FROM ${billingCustomers} customer
      JOIN ${accountLifecycle} lifecycle ON lifecycle.user_id=customer.user_id AND lifecycle.state='active'
      WHERE customer.environment=${event.environment}
        AND customer.app_user_id IN (SELECT value FROM json_each(${receivedIdsJson}))
    ), owner AS (
      SELECT user_id,app_user_id FROM active_identities
      ORDER BY CASE WHEN app_user_id=${event.appUserId} THEN 0 ELSE 1 END,user_id LIMIT 1
    )
    INSERT INTO ${billingWebhookInbox}
      (id,provider,project_id,environment,event_id,event_type,event_timestamp_at,
       app_user_id,related_app_user_ids,user_id,product_id,metadata_json,status,attempts,
       next_attempt_at,created_at,updated_at)
    SELECT ${id},${event.provider},${event.projectId},${event.environment},${event.eventId},
      ${event.eventType},${event.eventTimestampAt},owner.app_user_id,
      COALESCE((SELECT json_group_array(app_user_id) FROM (
        SELECT app_user_id FROM active_identities ORDER BY app_user_id
      )),'[]'),owner.user_id,${event.productId},${metadataJson},'pending',0,${now},${now},${now}
    FROM owner WHERE true
    ON CONFLICT(provider,project_id,environment,event_id) DO NOTHING`);
  const row = await db.select({
    id: billingWebhookInbox.id,
    status: billingWebhookInbox.status,
    createdAt: billingWebhookInbox.createdAt
  }).from(billingWebhookInbox).innerJoin(accountLifecycle, and(
    eq(accountLifecycle.userId, billingWebhookInbox.userId),
    eq(accountLifecycle.state, 'active')
  )).where(eq(billingWebhookInbox.id, id)).get();
  if (!row) return null;
  return { id, status: row.status, duplicate: row.createdAt !== now };
}

export async function claimWebhookInboxEvent(id: string, leaseMs = 30_000) {
  const token = crypto.randomUUID();
  const now = nowIso();
  const leaseExpiresAt = new Date(Date.now() + leaseMs).toISOString();
  await getDb().update(billingWebhookInbox).set({
    status: 'processing',
    attempts: sql`${billingWebhookInbox.attempts} + 1`,
    leaseToken: token,
    leaseExpiresAt,
    updatedAt: now
  }).where(and(
    eq(billingWebhookInbox.id, id),
    sql`(${billingWebhookInbox.status}='pending' OR ${billingWebhookInbox.status}='failed' OR (${billingWebhookInbox.status}='processing' AND ${billingWebhookInbox.leaseExpiresAt} <= ${now}))`,
    sql`(${billingWebhookInbox.nextAttemptAt} IS NULL OR ${billingWebhookInbox.nextAttemptAt} <= ${now})`
  )).run();
  const row = await getDb().select().from(billingWebhookInbox).where(eq(billingWebhookInbox.id, id)).get();
  return row?.leaseToken === token ? { token, row } : null;
}

export async function getWebhookInboxEvent(id: string) {
  return await getDb().select().from(billingWebhookInbox).where(eq(billingWebhookInbox.id, id)).get() ?? null;
}

export async function requeueWebhookInboxEvent(id: string) {
  const config = getBillingConfig();
  const now = nowIso();
  const updated = await getDb().update(billingWebhookInbox).set({
    status: 'pending',
    nextAttemptAt: now,
    leaseToken: null,
    leaseExpiresAt: null,
    processedAt: null,
    diagnosticCode: null,
    updatedAt: now
  }).where(and(
    eq(billingWebhookInbox.id, id),
    eq(billingWebhookInbox.environment, config.environment),
    eq(billingWebhookInbox.projectId, config.revenueCat.projectId),
    sql`${billingWebhookInbox.status} IN ('failed', 'ignored')`
  )).returning({ id: billingWebhookInbox.id }).get();
  return Boolean(updated);
}

export async function listDueWebhookInboxEvents(limit = 20) {
  const now = nowIso();
  const config = getBillingConfig();
  return await getDb().select({ id: billingWebhookInbox.id })
    .from(billingWebhookInbox)
    .where(and(
      eq(billingWebhookInbox.environment, config.environment),
      eq(billingWebhookInbox.projectId, config.revenueCat.projectId),
      or(
        eq(billingWebhookInbox.status, 'pending'),
        eq(billingWebhookInbox.status, 'failed'),
        and(eq(billingWebhookInbox.status, 'processing'), lte(billingWebhookInbox.leaseExpiresAt, now))
      ),
      or(sql`${billingWebhookInbox.nextAttemptAt} IS NULL`, lte(billingWebhookInbox.nextAttemptAt, now))
    ))
    .orderBy(asc(billingWebhookInbox.nextAttemptAt), asc(billingWebhookInbox.createdAt))
    .limit(Math.max(1, Math.min(100, Math.trunc(limit))));
}

export async function markWebhookInboxRetry(id: string, leaseToken: string, diagnosticCode: string) {
  const db = getDb();
  const row = await db.select({ attempts: billingWebhookInbox.attempts }).from(billingWebhookInbox).where(eq(billingWebhookInbox.id, id)).get();
  const attempts = row?.attempts ?? 1;
  const delayMs = Math.min(60 * 60_000, 30_000 * (2 ** Math.min(attempts - 1, 6)));
  const now = nowIso();
  await db.update(billingWebhookInbox).set({
    status: 'failed',
    nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
    leaseToken: null,
    leaseExpiresAt: null,
    diagnosticCode,
    updatedAt: now
  }).where(and(eq(billingWebhookInbox.id, id), eq(billingWebhookInbox.leaseToken, leaseToken))).run();
}

export async function markWebhookInboxIgnored(id: string, leaseToken: string, diagnosticCode: string) {
  const now = nowIso();
  await getDb().update(billingWebhookInbox).set({
    status: 'ignored',
    processedAt: now,
    leaseToken: null,
    leaseExpiresAt: null,
    diagnosticCode,
    updatedAt: now
  }).where(and(eq(billingWebhookInbox.id, id), eq(billingWebhookInbox.leaseToken, leaseToken))).run();
}

function offerWhere(userId: string, environment: string) {
  return and(eq(billingAcquisitionOffers.userId, userId), eq(billingAcquisitionOffers.environment, environment));
}

export async function getAcquisitionOffer(userId: string) {
  const environment = configuredEnvironment();
  return await getDb().select().from(billingAcquisitionOffers).where(offerWhere(userId, environment)).get() ?? null;
}

export async function recordAcquisitionOffer(userId: string, accountCreatedAt: string | null, resource?: string) {
  const db = getDb();
  const environment = configuredEnvironment();
  const now = nowIso();
  const rolloutAt = getBillingConfig().acquisitionRolloutAt;
  const eligible = Boolean(accountCreatedAt && rolloutAt
    && Number.isFinite(Date.parse(rolloutAt)) && accountCreatedAt >= new Date(rolloutAt).toISOString());
  await db.insert(billingAcquisitionOffers).values({
    userId,
    environment,
    accountCreatedAt,
    firstQualifyingActionAt: now,
    eligibleAt: eligible ? now : null,
    lastContextualTouchAt: resource ? now : null,
    lastContextualResource: resource ?? null,
    createdAt: now,
    updatedAt: now
  }).onConflictDoUpdate({
    target: [billingAcquisitionOffers.environment, billingAcquisitionOffers.userId],
    set: {
      lastContextualTouchAt: resource ? now : undefined,
      lastContextualResource: resource,
      accountCreatedAt: sql`COALESCE(${billingAcquisitionOffers.accountCreatedAt}, excluded.account_created_at)`,
      eligibleAt: sql`COALESCE(${billingAcquisitionOffers.eligibleAt}, excluded.eligible_at)`,
      updatedAt: now
    }
  }).run();
  return await getAcquisitionOffer(userId);
}

export async function claimAcquisitionOffer(userId: string) {
  const environment = configuredEnvironment();
  const now = nowIso();
  const claimed = await getDb().update(billingAcquisitionOffers).set({
    claimedAt: now, shownAt: now, updatedAt: now
  }).where(and(
    offerWhere(userId, environment),
    sql`${billingAcquisitionOffers.eligibleAt} IS NOT NULL`,
    sql`${billingAcquisitionOffers.claimedAt} IS NULL`,
    sql`${billingAcquisitionOffers.shownAt} IS NULL`,
    sql`${billingAcquisitionOffers.dismissedAt} IS NULL`,
    sql`NOT EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id=${userId}
      AND p.environment=${environment} AND p.plan='pro' AND p.valid_until > ${now})`,
    sql`NOT EXISTS (SELECT 1 FROM billing_entitlements e WHERE e.user_id=${userId}
      AND e.environment=${environment} AND e.pending_sync=1)`
  )).returning({ claimedAt: billingAcquisitionOffers.claimedAt }).get();
  return Boolean(claimed?.claimedAt);
}

export async function recordContextualOfferTouch(userId: string, resource: string) {
  const environment = configuredEnvironment();
  const now = nowIso();
  await getDb().insert(billingAcquisitionOffers).values({
    userId, environment, lastContextualTouchAt: now, lastContextualResource: resource,
    createdAt: now, updatedAt: now
  }).onConflictDoUpdate({
    target: [billingAcquisitionOffers.environment, billingAcquisitionOffers.userId],
    set: { lastContextualTouchAt: now, lastContextualResource: resource, updatedAt: now }
  }).run();
}

export async function dismissAcquisitionOffer(userId: string) {
  const environment = configuredEnvironment();
  await getDb().update(billingAcquisitionOffers).set({ dismissedAt: nowIso(), updatedAt: nowIso() }).where(offerWhere(userId, environment)).run();
}

export async function setMediaAccountingState(userId: string, state: 'pending' | 'ready' | 'locked') {
  const config = getBillingConfig();
  const now = nowIso();
  await getDb().insert(billingAccessProjection).values({
    userId,
    environment: config.environment,
    plan: 'free',
    validUntil: null,
    entitlementGeneration: 0,
    policyVersion: BILLING_POLICY_VERSION,
    mediaAccountingState: state,
    updatedAt: now
  }).onConflictDoUpdate({
    target: [billingAccessProjection.userId],
    set: { mediaAccountingState: state, updatedAt: now }
  }).run();
}

/** True when RevenueCat-verified paid Pro is projected for the active billing environment. */
export async function hasProjectedPaidPro(userId: string, now = nowIso()) {
  const row = await getDb().select({
    plan: billingAccessProjection.plan,
    validUntil: billingAccessProjection.validUntil
  }).from(billingAccessProjection).innerJoin(billingRuntimeState, and(
    eq(billingRuntimeState.id, 1),
    eq(billingAccessProjection.environment, billingRuntimeState.environment),
    eq(billingAccessProjection.policyVersion, billingRuntimeState.policyVersion)
  )).where(eq(billingAccessProjection.userId, userId)).get();
  return Boolean(row?.plan === 'pro' && row.validUntil && row.validUntil > now);
}

export async function readPersistedPlanLimits(plan: AccessPlan) {
  return await getDb().select().from(billingPlanLimits).where(eq(billingPlanLimits.plan, plan)).get();
}

export async function getBillingRuntimeState() {
  return await getDb().select().from(billingRuntimeState).where(eq(billingRuntimeState.id, 1)).get();
}

export async function listDueEntitlementRefreshUsers(limit = 10) {
  const config = getBillingConfig();
  const nowMs = Date.now();
  const staleBefore = new Date(nowMs - 5 * 60_000).toISOString();
  const nearExpiry = new Date(nowMs + 6 * 60 * 60_000).toISOString();
  return await getDb().select({ userId: billingEntitlements.userId })
    .from(billingEntitlements)
    .where(and(
      eq(billingEntitlements.environment, config.environment),
      lte(billingEntitlements.updatedAt, staleBefore),
      or(
        eq(billingEntitlements.pendingSync, 1),
        and(
          eq(billingEntitlements.isPro, 1),
          lte(billingEntitlements.lastVerifiedAt, staleBefore),
          lte(billingEntitlements.currentPeriodEndsAt, nearExpiry)
        )
      )
    ))
    .orderBy(asc(billingEntitlements.updatedAt))
    .limit(Math.max(1, Math.min(50, Math.trunc(limit))));
}
