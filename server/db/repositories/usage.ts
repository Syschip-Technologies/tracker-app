import crypto from 'node:crypto';
import { and, asc, eq, gt, inArray, lt, lte, or, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { executeD1Batch, getDb } from '../client';
import { selectInChunks } from '../utils';
import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import {
  billingAccessProjection,
  media,
  mediaStorageObjects,
  mediaUploadReservations
} from '../schema';
import { BILLING_POLICY_VERSION } from '~~/lib/domain/billing';
import {
  MEDIA_IMAGE_MAX_BYTES,
  MEDIA_DISPLAY_MAX_BYTES,
  MEDIA_ID_PATTERN,
  MEDIA_PREVIEW_MAX_BYTES,
  MEDIA_VIDEO_MAX_BYTES,
  isImageMediaContentType,
  isOriginalImageMediaContentType,
  isVideoMediaContentType,
  extForMediaContentType,
  mediaSizeLimitMessage
} from '~~/lib/domain/media';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { assertQuotaAvailable, mapQuotaError } from '~~/server/utils/entitlements';
import { setMediaAccountingState } from './billing';
import { headMediaBlob } from '~~/server/utils/blobMedia';

const DEFAULT_LEASE_DURATION_MS = 60 * 60 * 1000;
const MAX_RESERVATION_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_UPLOAD_PARTS = 10_000;
const RESERVATION_VISIBILITY_DELAYS_MS = [0, 20, 50, 100, 200, 400] as const;

const nowIso = () => new Date().toISOString();
const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

function billingUnavailable(message: string): never {
  throw createError({
    statusCode: 503,
    statusMessage: 'Media storage accounting is being prepared',
    data: { code: 'billing_unavailable', message }
  });
}

function parseParts(value: string): Record<string, number> {
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([key, size]) => (
      /^\d+$/.test(key) && Number.isInteger(size) && Number(size) > 0
    ))) as Record<string, number>;
  } catch {
    return {};
  }
}

function assertReservationPath(userId: string, mediaId: string, pathname: string) {
  const requiredPrefix = `users/${userId}/media/${mediaId}/`;
  if (!MEDIA_ID_PATTERN.test(mediaId) || !pathname.startsWith(requiredPrefix)
    || pathname.includes('%') || pathname.includes('..') || pathname.includes('\\')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media reservation pathname' });
  }
}

async function ensureMediaAccountingReady(userId: string) {
  const projection = await getDb().select().from(billingAccessProjection)
    .where(eq(billingAccessProjection.userId, userId)).get();
  if (projection?.mediaAccountingState === 'ready') return;
  if (projection?.mediaAccountingState === 'locked') {
    billingUnavailable('Media accounting is temporarily locked for reconciliation. Retry shortly.');
  }

  const unknown = await getDb().select({ count: sql<number>`count(*)` }).from(media).where(and(
    eq(media.userId, userId),
    sql`(${media.originalBytes} IS NULL OR ${media.originalBytes} < 0
      OR (${media.displayPathname} IS NOT NULL AND (${media.displayBytes} IS NULL OR ${media.displayBytes} < 0))
      OR ${media.thumbBytes} IS NULL OR ${media.thumbBytes} < 0)`
  )).get();
  if ((unknown?.count ?? 0) > 0) {
    billingUnavailable('Existing media sizes must be reconciled before another upload can start.');
  }
  const now = nowIso();
  await executeD1Batch([
    {
      sql: `INSERT OR IGNORE INTO billing_access_projection
        (user_id, environment, plan, entitlement_generation, policy_version, media_accounting_state, updated_at)
        VALUES (?, ?, 'free', 0, ?, 'pending', ?)`,
      params: [userId, getBillingConfig().environment, BILLING_POLICY_VERSION, now]
    },
    {
      sql: `INSERT OR IGNORE INTO media_storage_objects
        (id, user_id, pathname, media_id, role, byte_size, status, delete_attempts, created_at, updated_at)
        SELECT lower(hex(randomblob(16))), user_id, display_pathname, id, 'display', display_bytes,
          'stored', 0, created_at, ? FROM media WHERE user_id=? AND display_pathname IS NOT NULL
          AND display_bytes IS NOT NULL AND display_bytes >= 0`,
      params: [now, userId]
    },
    {
      sql: `INSERT OR IGNORE INTO media_storage_objects
        (id, user_id, pathname, media_id, role, byte_size, status, delete_attempts, created_at, updated_at)
        SELECT lower(hex(randomblob(16))), user_id, original_pathname, id, 'original', original_bytes,
          'stored', 0, created_at, ? FROM media WHERE user_id=? AND original_bytes IS NOT NULL AND original_bytes >= 0`,
      params: [now, userId]
    },
    {
      sql: `INSERT OR IGNORE INTO media_storage_objects
        (id, user_id, pathname, media_id, role, byte_size, status, delete_attempts, created_at, updated_at)
        SELECT lower(hex(randomblob(16))), user_id, thumb_pathname, id, 'preview', thumb_bytes,
          'stored', 0, created_at, ? FROM media WHERE user_id=? AND thumb_bytes IS NOT NULL AND thumb_bytes >= 0`,
      params: [now, userId]
    },
    {
      sql: `UPDATE billing_access_projection SET media_accounting_state='ready', updated_at=?
        WHERE user_id=? AND media_accounting_state='pending' AND NOT EXISTS (
          SELECT 1 FROM media m WHERE m.user_id=? AND (
            NOT EXISTS (SELECT 1 FROM media_storage_objects o WHERE o.pathname=m.original_pathname
              AND o.user_id=m.user_id AND o.media_id=m.id AND o.role='original' AND o.byte_size=m.original_bytes)
            OR (m.display_pathname IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM media_storage_objects o WHERE o.pathname=m.display_pathname
                AND o.user_id=m.user_id AND o.media_id=m.id AND o.role='display' AND o.byte_size=m.display_bytes))
            OR NOT EXISTS (SELECT 1 FROM media_storage_objects o WHERE o.pathname=m.thumb_pathname
              AND o.user_id=m.user_id AND o.media_id=m.id AND o.role='preview' AND o.byte_size=m.thumb_bytes)
          ))`,
      params: [now, userId, userId]
    }
  ]);
  const initialized = await getDb().select({ state: billingAccessProjection.mediaAccountingState })
    .from(billingAccessProjection).where(eq(billingAccessProjection.userId, userId)).get();
  if (initialized?.state !== 'ready') {
    billingUnavailable('Existing media ownership could not be reconciled automatically. Retry after operator review.');
  }
}

export interface CreateReservationArgs {
  userId: string;
  batchId?: string | null;
  mediaId: string;
  expectedBytes: number;
  contentType: string;
  allowedPathnames: string[];
  leaseDurationMs?: number;
}

export async function createMediaUploadReservation(args: CreateReservationArgs) {
  if (!Number.isSafeInteger(args.expectedBytes) || args.expectedBytes <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Expected upload size must be a positive integer' });
  }
  const uniquePathnames = Array.from(new Set(args.allowedPathnames));
  if (uniquePathnames.length !== 1) {
    throw createError({ statusCode: 400, statusMessage: 'Reserve each media object separately' });
  }
  const pathname = uniquePathnames[0]!;
  assertReservationPath(args.userId, args.mediaId, pathname);
  const filename = pathname.split('/').at(-1) || '';
  const isPreview = filename.startsWith('thumb.');
  const isDisplay = filename.startsWith('display.');
  const isOriginal = filename.startsWith('original.');
  const supportedContentType = isVideoMediaContentType(args.contentType)
    || (isOriginal ? isOriginalImageMediaContentType(args.contentType) : isImageMediaContentType(args.contentType));
  if (!supportedContentType || ((isPreview || isDisplay) && !isImageMediaContentType(args.contentType))) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported media reservation content type' });
  }
  const roleName = isPreview ? 'thumb' : isDisplay ? 'display' : isOriginal ? 'original' : null;
  if (!roleName || filename !== `${roleName}.${extForMediaContentType(args.contentType)}`) {
    throw createError({ statusCode: 400, statusMessage: 'Media reservation pathname does not match its role' });
  }
  const maxBytes = isPreview
    ? MEDIA_PREVIEW_MAX_BYTES
    : isDisplay ? MEDIA_DISPLAY_MAX_BYTES
    : isVideoMediaContentType(args.contentType) ? MEDIA_VIDEO_MAX_BYTES : MEDIA_IMAGE_MAX_BYTES;
  if (!isPreview && !isDisplay && !isOriginal) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported media reservation pathname' });
  }
  if (args.expectedBytes > maxBytes) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage(
      isVideoMediaContentType(args.contentType) ? 'video' : 'image',
      isPreview ? 'preview' : isDisplay ? 'display' : 'original'
    ) });
  }
  await ensureMediaAccountingReady(args.userId);
  await assertQuotaAvailable(args.userId, 'storage_bytes', args.expectedBytes);

  const db = getDb();
  const conflictingObject = await db.select({
    userId: mediaStorageObjects.userId,
    mediaId: mediaStorageObjects.mediaId
  }).from(mediaStorageObjects).where(eq(mediaStorageObjects.pathname, pathname)).get();
  if (conflictingObject) {
    throw createError({ statusCode: 409, statusMessage: 'This media pathname has already been allocated' });
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const requestedLease = Math.min(
    Math.max(1_000, args.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS),
    DEFAULT_LEASE_DURATION_MS
  );
  const leaseExpiresAt = new Date(nowMs + requestedLease).toISOString();
  const absoluteExpiresAt = new Date(nowMs + MAX_RESERVATION_LIFETIME_MS).toISOString();
  const reservationId = crypto.randomUUID();

  const existingReservation = await db.select().from(mediaUploadReservations)
    .where(eq(mediaUploadReservations.pathname, pathname)).get();
  if (existingReservation) {
    const reusable = existingReservation.userId === args.userId
      && existingReservation.mediaId === args.mediaId
      && existingReservation.contentType === args.contentType
      && (existingReservation.status === 'canceled' || existingReservation.status === 'completed');
    if (!reusable) {
      throw createError({ statusCode: 409, statusMessage: 'This media pathname has already been allocated' });
    }
  }

  try {
    const insert = db.insert(mediaUploadReservations).values({
      id: reservationId,
      userId: args.userId,
      batchId: args.batchId ?? null,
      mediaId: args.mediaId,
      pathname,
      expectedBytes: args.expectedBytes,
      acceptedBytes: 0,
      allowedPathnames: JSON.stringify([pathname]),
      status: 'active',
      uploadId: null,
      contentType: args.contentType,
      partsJson: '{}',
      leaseExpiresAt,
      absoluteExpiresAt,
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now
    });
    if (existingReservation) {
      // A retry is a new allocation: INSERT reapplies the atomic quota/accounting
      // guards, and a new ID fences off delayed cancellation of the old upload.
      // If cleanup or another retry wins, uniqueness rejects the insert and the
      // batch rolls back. Never reuse a path while an old storage write can settle.
      await executeD1Batch([
        {
          sql: `DELETE FROM media_upload_reservations
            WHERE id=? AND user_id=? AND revision=? AND status IN ('canceled','completed')
              AND NOT EXISTS (SELECT 1 FROM media_storage_objects WHERE pathname=?)
              AND NOT EXISTS (SELECT 1 FROM account_storage_producers WHERE pathname=?)`,
          params: [existingReservation.id, args.userId, existingReservation.revision, pathname, pathname]
        },
        insert.toSQL()
      ]);
    } else {
      await insert.run();
    }
  } catch (error) {
    const message = String((error as any)?.message || '');
    if (message.includes('UNIQUE') || message.includes('unique')) {
      throw createError({ statusCode: 409, statusMessage: 'This media pathname has already been allocated' });
    }
    await mapQuotaError(error, args.userId, 'storage_bytes', args.expectedBytes);
  }

  return { id: reservationId, pathname, leaseExpiresAt, absoluteExpiresAt, expectedBytes: args.expectedBytes };
}

export async function getMediaUploadReservation(userId: string, reservationId: string) {
  return await getDb().select().from(mediaUploadReservations).where(and(
    eq(mediaUploadReservations.id, reservationId),
    eq(mediaUploadReservations.userId, userId)
  )).get() ?? null;
}

export async function getActiveReservationForPath(userId: string, pathname: string, reservationId?: string | null) {
  const now = nowIso();
  return await getDb().select().from(mediaUploadReservations).where(and(
    eq(mediaUploadReservations.userId, userId),
    eq(mediaUploadReservations.pathname, pathname),
    ...(reservationId ? [eq(mediaUploadReservations.id, reservationId)] : []),
    eq(mediaUploadReservations.status, 'active'),
    sql`${mediaUploadReservations.leaseExpiresAt} > ${now}`,
    sql`${mediaUploadReservations.absoluteExpiresAt} > ${now}`
  )).get() ?? null;
}

export async function bindMediaMultipartUpload(args: {
  userId: string;
  reservationId: string;
  pathname: string;
  uploadId: string;
  contentType: string;
}) {
  const reservation = await getActiveReservationForPath(args.userId, args.pathname, args.reservationId);
  if (!reservation) throw createError({ statusCode: 409, statusMessage: 'Upload reservation expired' });
  if (reservation.uploadId && reservation.uploadId !== args.uploadId) {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation is already bound' });
  }
  if (reservation.contentType && reservation.contentType !== args.contentType) {
    throw createError({ statusCode: 409, statusMessage: 'Upload content type does not match its reservation' });
  }
  const now = nowIso();
  await getDb().update(mediaUploadReservations).set({
    uploadId: args.uploadId,
    contentType: args.contentType,
    lastActivityAt: now,
    leaseExpiresAt: new Date(Math.min(Date.now() + DEFAULT_LEASE_DURATION_MS, Date.parse(reservation.absoluteExpiresAt))).toISOString(),
    revision: sql`${mediaUploadReservations.revision} + 1`,
    updatedAt: now
  }).where(and(
    eq(mediaUploadReservations.id, reservation.id),
    eq(mediaUploadReservations.revision, reservation.revision)
  )).run();

  for (const delay of RESERVATION_VISIBILITY_DELAYS_MS) {
    if (delay) await wait(delay);
    const confirmed = await getActiveReservationForPath(args.userId, args.pathname, args.reservationId);
    if (confirmed?.uploadId === args.uploadId) return confirmed;
    if (confirmed?.uploadId && confirmed.uploadId !== args.uploadId) {
      throw createError({ statusCode: 409, statusMessage: 'Upload reservation is already bound' });
    }
  }
  throw createError({
    statusCode: 503,
    statusMessage: 'Upload reservation is still being prepared; retry shortly',
    data: { code: 'upload_reservation_pending' }
  });
}

export async function getActiveReservationForUpload(args: {
  userId: string;
  reservationId: string;
  pathname: string;
  uploadId: string;
}) {
  for (const delay of RESERVATION_VISIBILITY_DELAYS_MS) {
    if (delay) await wait(delay);
    const reservation = await getActiveReservationForPath(args.userId, args.pathname, args.reservationId);
    if (reservation?.uploadId === args.uploadId) return reservation;
    if (reservation?.uploadId && reservation.uploadId !== args.uploadId) {
      throw createError({ statusCode: 409, statusMessage: 'Upload ID does not match its reservation' });
    }
  }
  throw createError({
    statusCode: 503,
    statusMessage: 'Upload reservation is still being prepared; retry shortly',
    data: { code: 'upload_reservation_pending' }
  });
}

export async function recordMediaUploadPart(args: {
  userId: string;
  reservationId: string;
  pathname: string;
  uploadId: string;
  partNumber: number;
  byteSize: number;
}) {
  if (!Number.isInteger(args.partNumber) || args.partNumber < 1 || args.partNumber > MAX_UPLOAD_PARTS) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid upload part number' });
  }
  if (!Number.isSafeInteger(args.byteSize) || args.byteSize <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid upload part size' });
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const reservation = await getActiveReservationForPath(args.userId, args.pathname, args.reservationId);
    if (!reservation || !reservation.uploadId) {
      if (attempt < 3) {
        await wait(RESERVATION_VISIBILITY_DELAYS_MS[attempt + 2]!);
        continue;
      }
      throw createError({ statusCode: 503, statusMessage: 'Upload reservation is still being prepared; retry shortly' });
    }
    if (reservation.uploadId !== args.uploadId) {
      throw createError({ statusCode: 409, statusMessage: 'Upload reservation is not active for this upload' });
    }
    const parts = parseParts(reservation.partsJson);
    const partKey = String(args.partNumber);
    const priorBytes = parts[partKey];
    if (priorBytes !== undefined && priorBytes !== args.byteSize) {
      throw createError({ statusCode: 409, statusMessage: 'Upload part size changed during retry' });
    }
    if (priorBytes === args.byteSize) return reservation;
    parts[partKey] = args.byteSize;
    const acceptedBytes = Object.values(parts).reduce((total, size) => total + size, 0);
    if (acceptedBytes > reservation.expectedBytes) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Upload exceeded its reserved size',
        data: { code: 'reservation_size_exceeded' }
      });
    }
    const now = nowIso();
    await getDb().update(mediaUploadReservations).set({
      partsJson: JSON.stringify(parts),
      acceptedBytes,
      lastActivityAt: now,
      leaseExpiresAt: new Date(Math.min(Date.now() + DEFAULT_LEASE_DURATION_MS, Date.parse(reservation.absoluteExpiresAt))).toISOString(),
      revision: reservation.revision + 1,
      updatedAt: now
    }).where(and(
      eq(mediaUploadReservations.id, reservation.id),
      eq(mediaUploadReservations.revision, reservation.revision),
      eq(mediaUploadReservations.status, 'active')
    )).run();
    const changed = await getMediaUploadReservation(args.userId, args.reservationId);
    if (changed?.revision === reservation.revision + 1 && parseParts(changed.partsJson)[partKey] === args.byteSize) return changed;
  }
  throw createError({ statusCode: 409, statusMessage: 'Upload part is already being processed' });
}

export async function completeMediaUploadReservation(
  reservationId: string,
  storedObjects: Array<{ pathname: string; mediaId: string; role: 'original' | 'display' | 'preview'; byteSize: number }>,
  userIdOverride?: string
) {
  if (storedObjects.length !== 1) {
    throw createError({ statusCode: 400, statusMessage: 'Complete each reserved media object separately' });
  }
  const object = storedObjects[0]!;
  if (!Number.isSafeInteger(object.byteSize) || object.byteSize <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Stored object size is unavailable' });
  }
  const db = getDb();
  const reservation = await db.select().from(mediaUploadReservations)
    .where(eq(mediaUploadReservations.id, reservationId)).get();
  if (!reservation || (userIdOverride && reservation.userId !== userIdOverride)) {
    throw createError({ statusCode: 404, statusMessage: 'Upload reservation not found' });
  }
  if (reservation.pathname !== object.pathname || reservation.mediaId !== object.mediaId) {
    throw createError({ statusCode: 409, statusMessage: 'Stored object does not match its reservation' });
  }
  const existing = await db.select().from(mediaStorageObjects)
    .where(eq(mediaStorageObjects.pathname, object.pathname)).get();
  if (existing) {
    if (existing.userId !== reservation.userId || existing.mediaId !== reservation.mediaId || existing.role !== object.role) {
      throw createError({ statusCode: 409, statusMessage: 'Media pathname belongs to another allocation' });
    }
    if (reservation.status === 'completed') return existing;
  }
  if (reservation.status !== 'active') {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation is no longer active' });
  }

  const now = nowIso();
  try {
    await executeD1Batch([
      {
        sql: `INSERT OR IGNORE INTO media_storage_objects
          (id, user_id, pathname, media_id, role, byte_size, status, reservation_id, delete_attempts, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'stored', ?, 0, ?, ?)`,
        params: [crypto.randomUUID(), reservation.userId, object.pathname, object.mediaId, object.role, object.byteSize, reservation.id, now, now]
      },
      {
        sql: `UPDATE media_upload_reservations SET status='completed', accepted_bytes=?, last_activity_at=?, revision=revision+1, updated_at=?
          WHERE id=? AND user_id=? AND status='active'
          AND EXISTS (
            SELECT 1 FROM media_storage_objects
            WHERE pathname=? AND user_id=? AND media_id=? AND role=? AND byte_size=? AND status='stored'
          )`,
        params: [
          object.byteSize,
          now,
          now,
          reservation.id,
          reservation.userId,
          object.pathname,
          reservation.userId,
          object.mediaId,
          object.role,
          object.byteSize
        ]
      }
    ]);
  } catch (error) {
    await mapQuotaError(error, reservation.userId, 'storage_bytes', Math.max(0, object.byteSize - reservation.expectedBytes));
  }
  for (const delay of RESERVATION_VISIBILITY_DELAYS_MS) {
    if (delay) await wait(delay);
    const [completedReservation, completedObject] = await Promise.all([
      getMediaUploadReservation(reservation.userId, reservation.id),
      db.select().from(mediaStorageObjects).where(eq(mediaStorageObjects.pathname, object.pathname)).get()
    ]);
    if (
      completedReservation?.status === 'completed'
      && completedObject?.userId === reservation.userId
      && completedObject.mediaId === object.mediaId
      && completedObject.role === object.role
      && completedObject.byteSize === object.byteSize
    ) return completedObject;
  }
  throw createError({ statusCode: 503, statusMessage: 'Stored media allocation is still being finalized; retry shortly' });
}

export async function cancelMediaUploadReservation(userId: string, reservationId: string, storageAborted = false) {
  const reservation = await getMediaUploadReservation(userId, reservationId);
  if (!reservation || reservation.status !== 'active') return;
  const now = nowIso();
  const status = storageAborted || (!reservation.uploadId && reservation.acceptedBytes === 0)
    ? 'canceled'
    : 'cleanup_pending';
  await getDb().update(mediaUploadReservations).set({
    status,
    lastActivityAt: now,
    revision: reservation.revision + 1,
    updatedAt: now
  }).where(and(
    eq(mediaUploadReservations.id, reservationId),
    eq(mediaUploadReservations.userId, userId),
    eq(mediaUploadReservations.status, 'active')
  )).run();
}

export async function recordStoredMediaItem(args: {
  userId: string;
  mediaId: string;
  originalPathname: string;
  originalBytes?: number | null;
  displayPathname?: string | null;
  displayBytes?: number | null;
  thumbPathname?: string | null;
  thumbBytes?: number | null;
  reservationId?: string | null;
}) {
  const objects = [
    { pathname: args.originalPathname, bytes: args.originalBytes, role: 'original' },
    ...(args.displayPathname ? [{ pathname: args.displayPathname, bytes: args.displayBytes, role: 'display' }] : []),
    ...(args.thumbPathname ? [{ pathname: args.thumbPathname, bytes: args.thumbBytes, role: 'preview' }] : [])
  ] as const;
  for (const object of objects) {
    const ledger = await getDb().select().from(mediaStorageObjects)
      .where(eq(mediaStorageObjects.pathname, object.pathname)).get();
    if (!ledger || ledger.userId !== args.userId || ledger.mediaId !== args.mediaId || ledger.role !== object.role) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Upload must be completed with a valid reservation before attachment',
        data: { code: 'upload_reservation_required' }
      });
    }
    if (object.bytes == null || ledger.byteSize !== object.bytes) {
      throw createError({ statusCode: 409, statusMessage: 'Stored media metadata changed before attachment' });
    }
  }
}

export type OrphanedMediaPaths = { originalPathname: string; displayPathname: string | null; thumbPathname: string };

/** Statements that schedule a media allocation for deletion once nothing references it.
 * Every condition lives in SQL so it holds inside the caller's batch: product links,
 * new-memory drafts and active export pins all keep the allocation. A pinned original
 * is left `stored` (the pin guard trigger would otherwise abort the whole batch);
 * releasing the final pin schedules it. */
export function buildOrphanMediaCleanupStatements(userId: string, mediaId: string, now: string): D1BatchStatement[] {
  const noReferences = `NOT EXISTS (SELECT 1 FROM day_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_event_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_phase_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_event_media_drafts WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM media_storage_objects pinned
      JOIN account_export_media_pins pin ON pin.pathname=pinned.pathname
      WHERE pinned.user_id=? AND pinned.media_id=? AND pin.expires_at>?)`;
  const referenceParams = [userId, mediaId, userId, mediaId, userId, mediaId, userId, mediaId, userId, mediaId, now];
  return [
    {
      sql: `UPDATE media_storage_objects SET status='pending_delete', updated_at=?
        WHERE user_id=? AND media_id=? AND status='stored' AND ${noReferences}`,
      params: [now, userId, mediaId, ...referenceParams]
    },
    {
      sql: `DELETE FROM media WHERE user_id=? AND id=? AND ${noReferences}
        AND NOT EXISTS (
          SELECT 1 FROM media_storage_objects allocation
          WHERE allocation.user_id=? AND allocation.media_id=? AND allocation.status='stored'
        )`,
      params: [userId, mediaId, ...referenceParams, userId, mediaId]
    }
  ];
}

/** Removes product links (`unlink`) and schedules every media item that no longer has a
 * reference, in one batch, so a failure can never leave an unreferenced allocation
 * behind. Returns the paths of the media rows that are now gone, in `mediaIds` order. */
export async function unlinkAndMarkOrphanMedia(
  userId: string,
  mediaIds: readonly string[],
  unlink: D1BatchStatement[] = []
): Promise<(OrphanedMediaPaths | null)[]> {
  const db = getDb();
  const ids = Array.from(new Set(mediaIds));
  const candidates = await Promise.all(ids.map(async (mediaId) => {
    const [existing, allocations] = await Promise.all([
      db.select({
        originalPathname: media.originalPathname,
        displayPathname: media.displayPathname,
        thumbPathname: media.thumbPathname
      }).from(media).where(and(eq(media.userId, userId), eq(media.id, mediaId))).get(),
      db.select({ pathname: mediaStorageObjects.pathname, role: mediaStorageObjects.role })
        .from(mediaStorageObjects)
        .where(and(eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.mediaId, mediaId))).all()
    ]);
    const originalPathname = existing?.originalPathname
      || allocations.find(allocation => allocation.role === 'original')?.pathname;
    const thumbPathname = existing?.thumbPathname
      || allocations.find(allocation => allocation.role === 'preview')?.pathname;
    const displayPathname = existing?.displayPathname
      || allocations.find(allocation => allocation.role === 'display')?.pathname
      || null;
    return originalPathname && thumbPathname ? { mediaId, originalPathname, displayPathname, thumbPathname } : null;
  }));

  const now = nowIso();
  const cleanable = candidates.filter((candidate) => candidate !== null);
  await executeD1Batch([
    ...unlink,
    ...cleanable.flatMap(candidate => buildOrphanMediaCleanupStatements(userId, candidate.mediaId, now))
  ]);
  if (!cleanable.length) return mediaIds.map(() => null);

  const retained = new Set((await selectInChunks(cleanable.map(candidate => candidate.mediaId), chunk =>
    db.select({ id: media.id }).from(media)
      .where(and(eq(media.userId, userId), inArray(media.id, chunk))).all()
  )).map(row => row.id));
  const removed = new Map(cleanable
    .filter(candidate => !retained.has(candidate.mediaId))
    .map(({ mediaId, ...paths }) => [mediaId, paths] as const));
  return mediaIds.map(mediaId => removed.get(mediaId) ?? null);
}

/** Repairs allocations that an earlier non-atomic unlink left unreferenced: a media row
 * with stored objects but no product link, draft or active export pin. Only rows older
 * than the grace window are considered; each repair re-checks every condition in SQL. */
export async function reconcileUnreferencedMedia(limit = 50) {
  const db = getDb();
  const now = nowIso();
  const cutoff = new Date(Date.now() - 60 * 60_000).toISOString();
  const referenced = (table: string) => sql.raw(
    `EXISTS (SELECT 1 FROM ${table} link WHERE link.user_id = "media"."user_id" AND link.media_id = "media"."id")`
  );
  const rows = await db.selectDistinct({ userId: mediaStorageObjects.userId, mediaId: mediaStorageObjects.mediaId })
    .from(mediaStorageObjects)
    .innerJoin(media, and(eq(media.userId, mediaStorageObjects.userId), eq(media.id, mediaStorageObjects.mediaId)))
    .where(and(
      eq(mediaStorageObjects.status, 'stored'),
      lt(media.createdAt, cutoff),
      sql`NOT ${referenced('day_media')}`,
      sql`NOT ${referenced('story_event_media')}`,
      sql`NOT ${referenced('story_phase_media')}`,
      sql`NOT ${referenced('story_event_media_drafts')}`,
      // Pinned allocations are scheduled by the pin release; skipping them keeps the
      // bounded scan from filling with rows it cannot act on.
      sql`NOT EXISTS (SELECT 1 FROM media_storage_objects pinned
        JOIN account_export_media_pins pin ON pin.pathname = pinned.pathname
        WHERE pinned.user_id = ${media.userId} AND pinned.media_id = ${media.id} AND pin.expires_at > ${now})`
    ))
    .limit(Math.max(1, Math.min(100, limit)))
    .all();
  let checked = 0;
  for (const row of rows) {
    await executeD1Batch(buildOrphanMediaCleanupStatements(row.userId, row.mediaId, now));
    checked += 1;
  }
  return { checked };
}

export async function markOrphanMediaForDeletion(userId: string, mediaId: string) {
  return (await unlinkAndMarkOrphanMedia(userId, [mediaId]))[0] ?? null;
}

export async function authorizeMediaBlobDeletion(userId: string, pathname: string) {
  const db = getDb();
  const object = await db.select().from(mediaStorageObjects).where(and(
    eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.pathname, pathname)
  )).get();
  if (!object) return null;
  const now = nowIso();
  const noReferences = `NOT EXISTS (SELECT 1 FROM day_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_event_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_phase_media WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM story_event_media_drafts WHERE user_id=? AND media_id=?)
    AND NOT EXISTS (SELECT 1 FROM account_export_media_pins WHERE pathname=? AND expires_at>?)`;
  const referenceParams = [userId, object.mediaId, userId, object.mediaId, userId, object.mediaId,
    userId, object.mediaId, pathname, now];
  await executeD1Batch([{
    sql: `UPDATE media_storage_objects SET status='pending_delete',updated_at=?
      WHERE user_id=? AND pathname=? AND status IN ('stored','pending_delete','cleanup_pending') AND ${noReferences}`,
    params: [now, userId, pathname, ...referenceParams]
  }]);
  for (const delay of RESERVATION_VISIBILITY_DELAYS_MS) {
    if (delay) await wait(delay);
    const authorized = await db.select().from(mediaStorageObjects).where(and(
      eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.pathname, pathname),
      sql`${mediaStorageObjects.status} IN ('pending_delete','cleanup_pending')`
    )).get();
    if (authorized) return authorized;
  }
  throw createError({ statusCode: 409, statusMessage: 'Media is still in use' });
}

export async function markMediaStorageObjectDeleted(userId: string, pathname: string) {
  await getDb().delete(mediaStorageObjects).where(and(
    eq(mediaStorageObjects.userId, userId),
    eq(mediaStorageObjects.pathname, pathname),
    sql`${mediaStorageObjects.status} IN ('pending_delete', 'cleanup_pending')`
  )).run();
  for (const delay of RESERVATION_VISIBILITY_DELAYS_MS) {
    if (delay) await wait(delay);
    const remaining = await getDb().select({ pathname: mediaStorageObjects.pathname })
      .from(mediaStorageObjects)
      .where(and(eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.pathname, pathname)))
      .get();
    if (!remaining) return;
  }
  throw createError({ statusCode: 503, statusMessage: 'Media cleanup is still being finalized; retry shortly' });
}

export async function markMediaStorageDeleteFailed(userId: string, pathname: string, diagnosticCode: string) {
  await getDb().update(mediaStorageObjects).set({
    status: 'cleanup_pending',
    deleteAttempts: sql`${mediaStorageObjects.deleteAttempts} + 1`,
    lastErrorCode: diagnosticCode.slice(0, 100),
    updatedAt: nowIso()
  }).where(and(eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.pathname, pathname))).run();
}

export async function listMediaCleanupWork(limit = 20) {
  const now = nowIso();
  const db = getDb();
  const [objects, reservations] = await Promise.all([
    db.select().from(mediaStorageObjects)
      .where(or(
        sql`${mediaStorageObjects.status} IN ('pending_delete', 'cleanup_pending')`,
        and(
          eq(mediaStorageObjects.status, 'stored'),
          lte(mediaStorageObjects.unattachedExpiresAt, now),
          sql`NOT EXISTS (
            SELECT 1 FROM media
            WHERE user_id = ${mediaStorageObjects.userId} AND id = ${mediaStorageObjects.mediaId}
          )`
        )
      ))
      .orderBy(asc(mediaStorageObjects.updatedAt), asc(mediaStorageObjects.id))
      .limit(Math.max(1, Math.min(100, limit))),
    db.select().from(mediaUploadReservations)
      .where(and(
        or(
          eq(mediaUploadReservations.status, 'active'),
          eq(mediaUploadReservations.status, 'cleanup_pending')
        ),
        lte(mediaUploadReservations.leaseExpiresAt, now)
      ))
      .orderBy(asc(mediaUploadReservations.leaseExpiresAt), asc(mediaUploadReservations.id))
      .limit(Math.max(1, Math.min(100, limit)))
  ]);
  return { objects, reservations };
}

export async function markStaleUnattachedObjectForCleanup(userId: string, pathname: string) {
  const now = nowIso();
  await getDb().update(mediaStorageObjects).set({ status: 'pending_delete', updatedAt: now }).where(and(
    eq(mediaStorageObjects.userId, userId),
    eq(mediaStorageObjects.pathname, pathname),
    eq(mediaStorageObjects.status, 'stored'),
    lte(mediaStorageObjects.unattachedExpiresAt, now),
    sql`NOT EXISTS (
      SELECT 1 FROM media
      WHERE user_id = ${mediaStorageObjects.userId} AND id = ${mediaStorageObjects.mediaId}
    )`
  )).run();
  const row = await getDb().select({ status: mediaStorageObjects.status }).from(mediaStorageObjects).where(and(
    eq(mediaStorageObjects.userId, userId),
    eq(mediaStorageObjects.pathname, pathname)
  )).get();
  return row?.status === 'pending_delete';
}

export async function claimExpiredReservationForCleanup(id: string, leaseMs = 5 * 60_000) {
  const db = getDb();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const row = await db.select().from(mediaUploadReservations).where(eq(mediaUploadReservations.id, id)).get();
  if (!row || !['active', 'cleanup_pending'].includes(row.status) || row.leaseExpiresAt > now) return null;
  const nextRevision = row.revision + 1;
  await getDb().update(mediaUploadReservations).set({
    status: 'cleanup_pending',
    updatedAt: now,
    lastActivityAt: now,
    leaseExpiresAt: new Date(nowMs + leaseMs).toISOString(),
    revision: nextRevision
  }).where(and(
    eq(mediaUploadReservations.id, id),
    eq(mediaUploadReservations.status, row.status),
    eq(mediaUploadReservations.revision, row.revision),
    lte(mediaUploadReservations.leaseExpiresAt, now)
  )).run();
  const claimed = await db.select().from(mediaUploadReservations).where(eq(mediaUploadReservations.id, id)).get();
  return claimed?.revision === nextRevision && claimed.status === 'cleanup_pending' ? claimed : null;
}

export async function markReservationCleanupComplete(id: string, revision: number) {
  const now = nowIso();
  await getDb().update(mediaUploadReservations).set({
    status: 'abandoned',
    acceptedBytes: 0,
    updatedAt: now,
    lastActivityAt: now,
    revision: sql`${mediaUploadReservations.revision} + 1`
  }).where(and(
    eq(mediaUploadReservations.id, id),
    eq(mediaUploadReservations.status, 'cleanup_pending'),
    eq(mediaUploadReservations.revision, revision)
  )).run();
}

export async function backfillMediaStorage(userId: string, options: {
  dryRun?: boolean;
  cursor?: string | null;
  limit?: number;
  finalize?: boolean;
  resolveMetadata?: (pathname: string, contentType?: string | null) => Promise<{ size: number } | null>;
} = {}) {
  const db = getDb();
  const now = nowIso();
  // Unknown rows may produce four D1 statements (two objects plus recovered sizes).
  // Keep each batch below D1's conservative 100-statement operational ceiling.
  const limit = Math.max(1, Math.min(25, Math.trunc(options.limit ?? 25)));
  if (!options.dryRun && !options.cursor) await setMediaAccountingState(userId, 'locked');
  const rows = await db.select().from(media)
    .where(and(eq(media.userId, userId), options.cursor ? gt(media.id, options.cursor) : undefined))
    .orderBy(asc(media.id)).limit(limit + 1).all();
  const page = rows.slice(0, limit);
  const hasMore = rows.length > limit;
  let knownObjects = 0;
  let unknownObjects = 0;
  let missingObjects = 0;
  let totalBytes = 0;
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const resolveMetadata = options.resolveMetadata ?? headMediaBlob;

  for (const item of page) {
    for (const object of [
      { pathname: item.originalPathname, bytes: item.originalBytes, contentType: item.originalContentType, role: 'original' },
      { pathname: item.displayPathname, bytes: item.displayBytes, contentType: item.displayContentType, role: 'display' },
      { pathname: item.thumbPathname, bytes: item.thumbBytes, contentType: item.thumbContentType, role: 'preview' }
    ] as const) {
      if (!object.pathname) continue;
      let byteSize = object.bytes;
      if (byteSize == null || byteSize < 0) {
        const metadata = await resolveMetadata(object.pathname, object.contentType);
        byteSize = metadata?.size ?? null;
      }
      if (byteSize == null || byteSize < 0) {
        unknownObjects += 1;
        missingObjects += 1;
        continue;
      }
      knownObjects += 1;
      totalBytes += byteSize;
      statements.push({
        sql: `INSERT OR IGNORE INTO media_storage_objects
          (id, user_id, pathname, media_id, role, byte_size, status, delete_attempts, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'stored', 0, ?, ?)`,
        params: [crypto.randomUUID(), item.userId, object.pathname, item.id, object.role, byteSize, item.createdAt || now, now]
      });
      if (object.bytes == null || object.bytes < 0) {
        const byteColumn = object.role === 'original' ? 'original_bytes'
          : object.role === 'display' ? 'display_bytes' : 'thumb_bytes';
        const pathColumn = object.role === 'original' ? 'original_pathname'
          : object.role === 'display' ? 'display_pathname' : 'thumb_pathname';
        statements.push({
          sql: `UPDATE media SET ${byteColumn}=?
            WHERE user_id=? AND id=? AND ${pathColumn}=? AND ${byteColumn} IS NULL`,
          params: [byteSize, userId, item.id, object.pathname]
        });
      }
    }
  }

  if (!options.dryRun && statements.length) await executeD1Batch(statements);
  const nextCursor = hasMore ? page.at(-1)!.id : null;
  if (!options.dryRun && options.finalize && !hasMore && unknownObjects === 0) {
    const mismatch = await db.select({ count: sql<number>`count(*)` }).from(media).where(and(
      eq(media.userId, userId),
      sql`NOT EXISTS (SELECT 1 FROM media_storage_objects o WHERE o.pathname=${media.originalPathname}
        AND o.user_id=${media.userId} AND o.media_id=${media.id} AND o.role='original' AND o.byte_size=${media.originalBytes})
        OR (${media.displayPathname} IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM media_storage_objects o WHERE o.pathname=${media.displayPathname}
            AND o.user_id=${media.userId} AND o.media_id=${media.id} AND o.role='display'
            AND o.byte_size=${media.displayBytes}))
        OR NOT EXISTS (SELECT 1 FROM media_storage_objects o WHERE o.pathname=${media.thumbPathname}
        AND o.user_id=${media.userId} AND o.media_id=${media.id} AND o.role='preview' AND o.byte_size=${media.thumbBytes})`
    )).get();
    if ((mismatch?.count ?? 0) === 0) await setMediaAccountingState(userId, 'ready');
  }
  const [referenced, accounted] = await Promise.all([
    db.select({ bytes: sql<number>`coalesce(sum(coalesce(${media.originalBytes}, 0)
      + coalesce(${media.displayBytes}, 0) + coalesce(${media.thumbBytes}, 0)), 0)` })
      .from(media).where(eq(media.userId, userId)).get(),
    db.select({ bytes: sql<number>`coalesce(sum(${mediaStorageObjects.byteSize}), 0)` })
      .from(mediaStorageObjects).where(and(eq(mediaStorageObjects.userId, userId),
        sql`${mediaStorageObjects.status} IN ('stored', 'pending_delete', 'cleanup_pending')`)).get()
  ]);
  return {
    scanned: page.length,
    knownObjects,
    unknownObjects,
    missingObjects,
    processedObjects: options.dryRun ? 0 : knownObjects,
    totalBytes,
    nextCursor,
    referencedKnownBytes: referenced?.bytes ?? 0,
    accountedBytes: accounted?.bytes ?? 0,
    aggregateDifferenceBytes: (accounted?.bytes ?? 0) - (referenced?.bytes ?? 0),
    policyVersion: BILLING_POLICY_VERSION,
    environment: getBillingConfig().environment,
    dryRun: Boolean(options.dryRun)
  };
}
