import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../client';
import {
  billingCustomers,
  billingEntitlements,
  billingWebhookInbox,
  billingAcquisitionOffers
} from '../schema';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import type { NormalizedEntitlementSnapshot } from '~~/server/utils/revenueCat';

const nowIso = () => new Date().toISOString();

export interface BillingCustomer {
  userId: string;
  environment: string;
  appUserId: string;
  revenueCatId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function getOrCreateBillingCustomer(
  userId: string,
  environmentOverride?: string
): Promise<BillingCustomer> {
  const db = getDb();
  const config = getBillingConfig();
  const environment = environmentOverride || config.environment;

  const existing = await db
    .select()
    .from(billingCustomers)
    .where(and(eq(billingCustomers.userId, userId), eq(billingCustomers.environment, environment)))
    .get();

  if (existing) {
    return existing as BillingCustomer;
  }

  const appUserId = crypto.randomUUID();
  const now = nowIso();

  try {
    await db.insert(billingCustomers).values({
      userId,
      environment,
      appUserId,
      createdAt: now,
      updatedAt: now
    }).run();
  } catch (err) {
    // If concurrent insert happened, fetch and return
    const retry = await db
      .select()
      .from(billingCustomers)
      .where(and(eq(billingCustomers.userId, userId), eq(billingCustomers.environment, environment)))
      .get();
    if (retry) return retry as BillingCustomer;
    throw err;
  }

  return {
    userId,
    environment,
    appUserId,
    revenueCatId: null,
    createdAt: now,
    updatedAt: now
  };
}

export async function getBillingCustomerByAppUserId(
  appUserId: string
): Promise<BillingCustomer | null> {
  const db = getDb();
  const row = await db
    .select()
    .from(billingCustomers)
    .where(eq(billingCustomers.appUserId, appUserId))
    .get();
  return (row as BillingCustomer) ?? null;
}

export async function getBillingEntitlement(userId: string) {
  const db = getDb();
  const row = await db
    .select()
    .from(billingEntitlements)
    .where(eq(billingEntitlements.userId, userId))
    .get();
  return row ?? null;
}

export async function saveBillingEntitlement(
  userId: string,
  snapshot: NormalizedEntitlementSnapshot
) {
  const db = getDb();
  const now = nowIso();

  const existing = await db
    .select({ fencingGeneration: billingEntitlements.fencingGeneration })
    .from(billingEntitlements)
    .where(eq(billingEntitlements.userId, userId))
    .get();

  const nextGeneration = (existing?.fencingGeneration ?? 0) + 1;

  await db
    .insert(billingEntitlements)
    .values({
      userId,
      isPro: snapshot.isPro ? 1 : 0,
      plan: snapshot.plan,
      cadence: snapshot.cadence,
      source: snapshot.source,
      status: snapshot.status,
      trialStartsAt: snapshot.trialStartsAt,
      trialEndsAt: snapshot.trialEndsAt,
      currentPeriodStartsAt: snapshot.currentPeriodStartsAt,
      currentPeriodEndsAt: snapshot.currentPeriodEndsAt,
      cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd ? 1 : 0,
      lastVerifiedAt: snapshot.lastVerifiedAt,
      fencingGeneration: nextGeneration,
      rawSnapshot: JSON.stringify(snapshot.rawSnapshot),
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [billingEntitlements.userId],
      set: {
        isPro: snapshot.isPro ? 1 : 0,
        plan: snapshot.plan,
        cadence: snapshot.cadence,
        source: snapshot.source,
        status: snapshot.status,
        trialStartsAt: snapshot.trialStartsAt,
        trialEndsAt: snapshot.trialEndsAt,
        currentPeriodStartsAt: snapshot.currentPeriodStartsAt,
        currentPeriodEndsAt: snapshot.currentPeriodEndsAt,
        cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd ? 1 : 0,
        lastVerifiedAt: snapshot.lastVerifiedAt,
        fencingGeneration: nextGeneration,
        rawSnapshot: JSON.stringify(snapshot.rawSnapshot),
        updatedAt: now
      }
    })
    .run();
}

export async function insertWebhookInboxEvent(event: {
  id: string;
  provider?: string;
  environment: string;
  eventType: string;
  appUserId: string;
  userId?: string | null;
  payload: string;
}): Promise<{ alreadyProcessed: boolean }> {
  const db = getDb();
  const existing = await db
    .select({ status: billingWebhookInbox.status })
    .from(billingWebhookInbox)
    .where(eq(billingWebhookInbox.id, event.id))
    .get();

  if (existing) {
    if (existing.status === 'processed') {
      return { alreadyProcessed: true };
    }
    return { alreadyProcessed: false };
  }

  const now = nowIso();
  await db.insert(billingWebhookInbox).values({
    id: event.id,
    provider: event.provider || 'revenuecat',
    environment: event.environment,
    eventType: event.eventType,
    appUserId: event.appUserId,
    userId: event.userId ?? null,
    payload: event.payload,
    status: 'pending',
    attempts: 0,
    createdAt: now,
    updatedAt: now
  }).run();

  return { alreadyProcessed: false };
}

export async function claimPendingWebhookInbox(
  leaseToken: string,
  leaseDurationMs = 60_000,
  limit = 10
) {
  const db = getDb();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + leaseDurationMs).toISOString();

  // Claim pending or expired processing items
  const items = await db
    .select()
    .from(billingWebhookInbox)
    .where(
      sql`${billingWebhookInbox.status} = 'pending' OR (${billingWebhookInbox.status} = 'processing' AND ${billingWebhookInbox.leaseExpiresAt} < ${now})`
    )
    .limit(limit)
    .all();

  for (const item of items) {
    await db
      .update(billingWebhookInbox)
      .set({
        status: 'processing',
        leaseToken,
        leaseExpiresAt: expiresAt,
        attempts: sql`${billingWebhookInbox.attempts} + 1`,
        updatedAt: now
      })
      .where(eq(billingWebhookInbox.id, item.id))
      .run();
  }

  return items;
}

export async function markWebhookInboxProcessed(id: string, leaseToken?: string) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(billingWebhookInbox)
    .set({
      status: 'processed',
      processedAt: now,
      updatedAt: now,
      leaseToken: null,
      leaseExpiresAt: null
    })
    .where(
      leaseToken
        ? and(eq(billingWebhookInbox.id, id), eq(billingWebhookInbox.leaseToken, leaseToken))
        : eq(billingWebhookInbox.id, id)
    )
    .run();
}

export async function markWebhookInboxFailed(
  id: string,
  error: string,
  leaseToken?: string
) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(billingWebhookInbox)
    .set({
      status: 'failed',
      lastError: error,
      updatedAt: now,
      leaseToken: null,
      leaseExpiresAt: null
    })
    .where(
      leaseToken
        ? and(eq(billingWebhookInbox.id, id), eq(billingWebhookInbox.leaseToken, leaseToken))
        : eq(billingWebhookInbox.id, id)
    )
    .run();
}

export async function getAcquisitionOffer(userId: string) {
  const db = getDb();
  const row = await db
    .select()
    .from(billingAcquisitionOffers)
    .where(eq(billingAcquisitionOffers.userId, userId))
    .get();
  return row ?? null;
}

export async function recordAcquisitionOffer(userId: string, resource?: string) {
  const db = getDb();
  const now = nowIso();
  const existing = await getAcquisitionOffer(userId);
  if (existing) {
    await db
      .update(billingAcquisitionOffers)
      .set({
        shownAt: existing.shownAt || now,
        lastContextualTouchAt: now,
        lastContextualResource: resource || existing.lastContextualResource,
        updatedAt: now
      })
      .where(eq(billingAcquisitionOffers.userId, userId))
      .run();
    return (await getAcquisitionOffer(userId))!;
  }

  await db
    .insert(billingAcquisitionOffers)
    .values({
      userId,
      firstQualifyingActionAt: now,
      shownAt: now,
      lastContextualTouchAt: now,
      lastContextualResource: resource ?? null,
      createdAt: now,
      updatedAt: now
    })
    .run();

  return (await getAcquisitionOffer(userId))!;
}

export async function dismissAcquisitionOffer(userId: string) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(billingAcquisitionOffers)
    .set({
      dismissedAt: now,
      updatedAt: now
    })
    .where(eq(billingAcquisitionOffers.userId, userId))
    .run();
}

export async function convertAcquisitionOffer(userId: string) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(billingAcquisitionOffers)
    .set({
      convertedAt: now,
      updatedAt: now
    })
    .where(eq(billingAcquisitionOffers.userId, userId))
    .run();
}
