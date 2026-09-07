import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import {
  mediaStorageObjects,
  mediaUploadReservations,
  billingEntitlements,
  media
} from '../schema';
import { PLAN_LIMITS, evaluateQuotaState } from '~~/lib/domain/billing';

const nowIso = () => new Date().toISOString();
const DEFAULT_LEASE_DURATION_MS = 60 * 60 * 1000; // 60 minutes

export interface CreateReservationArgs {
  userId: string;
  batchId?: string | null;
  mediaId: string;
  expectedBytes: number;
  allowedPathnames: string[];
  leaseDurationMs?: number;
}

export async function createMediaUploadReservation(args: CreateReservationArgs) {
  const db = getDb();
  const now = nowIso();
  const leaseExpiresAt = new Date(Date.now() + (args.leaseDurationMs || DEFAULT_LEASE_DURATION_MS)).toISOString();

  // 1. Get entitlement and storage limits
  const entitlement = await db
    .select()
    .from(billingEntitlements)
    .where(eq(billingEntitlements.userId, args.userId))
    .get();
  const isPro = entitlement ? Boolean(entitlement.isPro) : false;
  const limit = isPro ? PLAN_LIMITS.pro.maxStorageBytes : PLAN_LIMITS.free.maxStorageBytes;

  // 2. Compute current stored + reserved bytes
  const storedRow = await db
    .select({ total: sql<number>`coalesce(sum(${mediaStorageObjects.byteSize}), 0)` })
    .from(mediaStorageObjects)
    .where(and(eq(mediaStorageObjects.userId, args.userId), eq(mediaStorageObjects.status, 'stored')))
    .get();
  const usedBytes = storedRow?.total ?? 0;

  const reservedRow = await db
    .select({ total: sql<number>`coalesce(sum(${mediaUploadReservations.expectedBytes}), 0)` })
    .from(mediaUploadReservations)
    .where(
      and(
        eq(mediaUploadReservations.userId, args.userId),
        eq(mediaUploadReservations.status, 'active'),
        sql`${mediaUploadReservations.leaseExpiresAt} > ${now}`
      )
    )
    .get();
  const reservedBytes = reservedRow?.total ?? 0;
  const totalChargedBytes = usedBytes + reservedBytes;

  const evalState = evaluateQuotaState(totalChargedBytes, limit, args.expectedBytes);
  if (!evalState.allowed) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Storage quota exceeded for upload',
      data: {
        code: 'quota_exceeded',
        resource: 'storage_bytes',
        used: totalChargedBytes,
        limit,
        requestedDelta: args.expectedBytes,
        remainingCapacity: evalState.remainingCapacity
      }
    });
  }

  const reservationId = crypto.randomUUID();
  await db.insert(mediaUploadReservations).values({
    id: reservationId,
    userId: args.userId,
    batchId: args.batchId ?? null,
    mediaId: args.mediaId,
    expectedBytes: args.expectedBytes,
    allowedPathnames: JSON.stringify(args.allowedPathnames),
    status: 'active',
    leaseExpiresAt,
    createdAt: now,
    updatedAt: now
  }).run();

  return {
    id: reservationId,
    leaseExpiresAt,
    expectedBytes: args.expectedBytes
  };
}

export async function getActiveReservationForPath(userId: string, pathname: string) {
  const db = getDb();
  const now = nowIso();

  const rows = await db
    .select()
    .from(mediaUploadReservations)
    .where(
      and(
        eq(mediaUploadReservations.userId, userId),
        eq(mediaUploadReservations.status, 'active'),
        sql`${mediaUploadReservations.leaseExpiresAt} > ${now}`
      )
    )
    .all();

  for (const row of rows) {
    try {
      const paths = JSON.parse(row.allowedPathnames) as string[];
      if (Array.isArray(paths) && paths.includes(pathname)) {
        return row;
      }
    } catch {
      // ignore JSON parse error
    }
  }

  return null;
}

export async function completeMediaUploadReservation(
  reservationId: string,
  storedObjects: Array<{ pathname: string; mediaId: string; role: 'original' | 'preview'; byteSize: number }>
) {
  const db = getDb();
  const now = nowIso();

  const reservation = await db
    .select()
    .from(mediaUploadReservations)
    .where(eq(mediaUploadReservations.id, reservationId))
    .get();

  if (!reservation) return;

  // Insert or update stored objects
  for (const obj of storedObjects) {
    await db
      .insert(mediaStorageObjects)
      .values({
        id: crypto.randomUUID(),
        userId: reservation.userId,
        pathname: obj.pathname,
        mediaId: obj.mediaId,
        role: obj.role,
        byteSize: obj.byteSize,
        status: 'stored',
        reservationId,
        createdAt: now,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: [mediaStorageObjects.pathname],
        set: {
          byteSize: obj.byteSize,
          status: 'stored',
          updatedAt: now
        }
      })
      .run();
  }

  // Mark reservation completed
  await db
    .update(mediaUploadReservations)
    .set({
      status: 'completed',
      updatedAt: now
    })
    .where(eq(mediaUploadReservations.id, reservationId))
    .run();
}

export async function cancelMediaUploadReservation(userId: string, reservationId: string) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(mediaUploadReservations)
    .set({
      status: 'canceled',
      updatedAt: now
    })
    .where(
      and(
        eq(mediaUploadReservations.id, reservationId),
        eq(mediaUploadReservations.userId, userId)
      )
    )
    .run();
}

export async function recordStoredMediaItem(args: {
  userId: string;
  mediaId: string;
  originalPathname: string;
  originalBytes?: number | null;
  thumbPathname?: string | null;
  thumbBytes?: number | null;
  reservationId?: string | null;
}) {
  const db = getDb();
  const now = nowIso();

  if (args.originalPathname) {
    await db
      .insert(mediaStorageObjects)
      .values({
        id: crypto.randomUUID(),
        userId: args.userId,
        pathname: args.originalPathname,
        mediaId: args.mediaId,
        role: 'original',
        byteSize: Math.max(0, args.originalBytes ?? 0),
        status: 'stored',
        reservationId: args.reservationId ?? null,
        createdAt: now,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: [mediaStorageObjects.pathname],
        set: {
          byteSize: Math.max(0, args.originalBytes ?? 0),
          status: 'stored',
          updatedAt: now
        }
      })
      .run();
  }

  if (args.thumbPathname) {
    await db
      .insert(mediaStorageObjects)
      .values({
        id: crypto.randomUUID(),
        userId: args.userId,
        pathname: args.thumbPathname,
        mediaId: args.mediaId,
        role: 'preview',
        byteSize: Math.max(0, args.thumbBytes ?? 0),
        status: 'stored',
        reservationId: args.reservationId ?? null,
        createdAt: now,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: [mediaStorageObjects.pathname],
        set: {
          byteSize: Math.max(0, args.thumbBytes ?? 0),
          status: 'stored',
          updatedAt: now
        }
      })
      .run();
  }

  if (args.reservationId) {
    await db
      .update(mediaUploadReservations)
      .set({
        status: 'completed',
        updatedAt: now
      })
      .where(eq(mediaUploadReservations.id, args.reservationId))
      .run();
  } else if (args.mediaId) {
    await db
      .update(mediaUploadReservations)
      .set({
        status: 'completed',
        updatedAt: now
      })
      .where(
        and(
          eq(mediaUploadReservations.userId, args.userId),
          eq(mediaUploadReservations.mediaId, args.mediaId),
          eq(mediaUploadReservations.status, 'active')
        )
      )
      .run();
  }
}

export async function deleteMediaStorageObject(userId: string, pathname: string) {
  const db = getDb();
  await db
    .delete(mediaStorageObjects)
    .where(
      and(
        eq(mediaStorageObjects.userId, userId),
        eq(mediaStorageObjects.pathname, pathname)
      )
    )
    .run();
}

export async function backfillMediaStorage(userId?: string) {
  const db = getDb();
  const now = nowIso();

  const mediaRows = await db
    .select()
    .from(media)
    .where(userId ? eq(media.userId, userId) : sql`1 = 1`)
    .all();

  let insertedCount = 0;
  let totalBytes = 0;

  for (const item of mediaRows) {
    if (item.originalPathname) {
      const bytes = Math.max(0, item.originalBytes ?? 0);
      await db
        .insert(mediaStorageObjects)
        .values({
          id: crypto.randomUUID(),
          userId: item.userId,
          pathname: item.originalPathname,
          mediaId: item.id,
          role: 'original',
          byteSize: bytes,
          status: 'stored',
          createdAt: item.createdAt || now,
          updatedAt: now
        })
        .onConflictDoNothing({ target: [mediaStorageObjects.pathname] })
        .run();
      insertedCount++;
      totalBytes += bytes;
    }

    if (item.thumbPathname) {
      const bytes = Math.max(0, item.thumbBytes ?? 0);
      await db
        .insert(mediaStorageObjects)
        .values({
          id: crypto.randomUUID(),
          userId: item.userId,
          pathname: item.thumbPathname,
          mediaId: item.id,
          role: 'preview',
          byteSize: bytes,
          status: 'stored',
          createdAt: item.createdAt || now,
          updatedAt: now
        })
        .onConflictDoNothing({ target: [mediaStorageObjects.pathname] })
        .run();
      insertedCount++;
      totalBytes += bytes;
    }
  }

  return {
    scanned: mediaRows.length,
    inserted: insertedCount,
    totalBytes
  };
}
