import { and, eq, or, sql } from 'drizzle-orm';
import { executeD1Batch, getDb } from '../client';
import { pushDeviceTokens } from '../schema';

export type PushDevicePlatform = 'ios' | 'android' | 'unknown';
export type PushProvider = 'fcm';

export type UpsertPushDeviceTokenInput = {
  deviceId: string;
  fcmToken: string;
  platform: PushDevicePlatform;
  provider?: PushProvider;
  appVersion?: string | null;
  routingVersion?: number;
  notificationMediaVersion?: number;
};

export type RevokePushDeviceTokenInput = {
  deviceId?: string | null;
  fcmToken?: string | null;
};

const nowIso = () => new Date().toISOString();

export async function upsertPushDeviceToken(userId: string, input: UpsertPushDeviceTokenInput) {
  const db = getDb();
  const now = nowIso();

  const revokePreviousOwner = db
    .update(pushDeviceTokens)
    .set({
      enabled: 0,
      revokedAt: now,
      updatedAt: now
    })
    // A device rings for one account: its earlier accounts' rows go too, even under an older token.
    .where(and(
      or(eq(pushDeviceTokens.fcmToken, input.fcmToken), eq(pushDeviceTokens.deviceId, input.deviceId)),
      sql`${pushDeviceTokens.userId} != ${userId}`
    ))
    .toSQL();

  const payload = {
    userId,
    deviceId: input.deviceId,
    fcmToken: input.fcmToken,
    platform: input.platform,
    provider: input.provider ?? 'fcm',
    appVersion: input.appVersion ?? null,
    routingVersion: input.routingVersion ?? 1,
    notificationMediaVersion: input.notificationMediaVersion ?? 0,
    enabled: 1,
    createdAt: now,
    updatedAt: now,
    lastSeenAt: now,
    revokedAt: null
  };

  const bindCurrentOwner = db
    .insert(pushDeviceTokens)
    .values(payload)
    .onConflictDoUpdate({
      target: [pushDeviceTokens.userId, pushDeviceTokens.deviceId],
      set: {
        fcmToken: payload.fcmToken,
        platform: payload.platform,
        provider: payload.provider,
        appVersion: payload.appVersion,
        routingVersion: payload.routingVersion,
        notificationMediaVersion: payload.notificationMediaVersion,
        enabled: payload.enabled,
        updatedAt: payload.updatedAt,
        lastSeenAt: payload.lastSeenAt,
        revokedAt: payload.revokedAt
      }
    })
    .toSQL();

  // D1 batches are transactional. A token can therefore never remain enabled
  // for both the previous and current account between these two writes.
  await executeD1Batch([revokePreviousOwner, bindCurrentOwner]);

  return payload;
}

export async function revokePushDeviceToken(userId: string, input: RevokePushDeviceTokenInput) {
  const db = getDb();
  const now = nowIso();
  const conditions = [eq(pushDeviceTokens.userId, userId)];

  if (input.deviceId) {
    conditions.push(eq(pushDeviceTokens.deviceId, input.deviceId));
  }
  if (input.fcmToken) {
    conditions.push(eq(pushDeviceTokens.fcmToken, input.fcmToken));
  }
  if (!input.deviceId && !input.fcmToken) {
    return { revoked: false };
  }

  await db
    .update(pushDeviceTokens)
    .set({
      enabled: 0,
      updatedAt: now,
      revokedAt: now
    })
    .where(and(...conditions))
    .run();

  return { revoked: true };
}

export async function listEnabledPushDeviceTokens(userId: string) {
  const db = getDb();
  return await db
    .select()
    .from(pushDeviceTokens)
    .where(and(
      eq(pushDeviceTokens.userId, userId),
      eq(pushDeviceTokens.enabled, 1)
    ))
    .all();
}
