import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../client';
import { pushDeviceTokens } from '../schema';

export type PushDevicePlatform = 'ios' | 'android' | 'unknown';
export type PushProvider = 'fcm';

export type UpsertPushDeviceTokenInput = {
  deviceId: string;
  fcmToken: string;
  platform: PushDevicePlatform;
  provider?: PushProvider;
  appVersion?: string | null;
};

export type RevokePushDeviceTokenInput = {
  deviceId?: string | null;
  fcmToken?: string | null;
};

const nowIso = () => new Date().toISOString();

export async function upsertPushDeviceToken(userId: string, input: UpsertPushDeviceTokenInput) {
  const db = getDb();
  const now = nowIso();

  // Atomically revoke any existing association of this fcmToken to other users
  await db
    .update(pushDeviceTokens)
    .set({
      enabled: 0,
      revokedAt: now,
      updatedAt: now
    })
    .where(and(eq(pushDeviceTokens.fcmToken, input.fcmToken), sql`${pushDeviceTokens.userId} != ${userId}`))
    .run();

  const existing = await db
    .select({
      createdAt: pushDeviceTokens.createdAt
    })
    .from(pushDeviceTokens)
    .where(and(
      eq(pushDeviceTokens.userId, userId),
      eq(pushDeviceTokens.deviceId, input.deviceId)
    ))
    .get() as { createdAt: string } | undefined;

  const payload = {
    userId,
    deviceId: input.deviceId,
    fcmToken: input.fcmToken,
    platform: input.platform,
    provider: input.provider ?? 'fcm',
    appVersion: input.appVersion ?? null,
    enabled: 1,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    lastSeenAt: now,
    revokedAt: null
  };

  await db
    .insert(pushDeviceTokens)
    .values(payload)
    .onConflictDoUpdate({
      target: [pushDeviceTokens.userId, pushDeviceTokens.deviceId],
      set: {
        fcmToken: payload.fcmToken,
        platform: payload.platform,
        provider: payload.provider,
        appVersion: payload.appVersion,
        enabled: payload.enabled,
        updatedAt: payload.updatedAt,
        lastSeenAt: payload.lastSeenAt,
        revokedAt: payload.revokedAt
      }
    })
    .run();

  return payload;
}

export async function revokePushDeviceToken(userId: string, input: RevokePushDeviceTokenInput) {
  const db = getDb();
  const now = nowIso();
  const conditions = [eq(pushDeviceTokens.userId, userId)];

  if (input.deviceId) {
    conditions.push(eq(pushDeviceTokens.deviceId, input.deviceId));
  } else if (input.fcmToken) {
    conditions.push(eq(pushDeviceTokens.fcmToken, input.fcmToken));
  } else {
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
