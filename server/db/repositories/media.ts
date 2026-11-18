import { and, asc, eq, sql } from 'drizzle-orm';
import { assertContentWriteAccess } from '~~/server/utils/entitlements';
import { createError } from 'h3';
import { executeD1Batch, getDb } from '~~/server/db/client';
import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import { dayMedia, days, media } from '~~/server/db/schema';
import type { MediaKind, MediaOriginalNormalization } from '~~/lib/domain/media';
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media';
import { recordStoredMediaItem, unlinkAndMarkOrphanMedia } from '~~/server/db/repositories/usage';

const nowIso = () => new Date().toISOString();

export type MediaSource = 'desktop' | 'phone';

export type DayMediaItem = {
  id: string;
  mediaKind: MediaKind;
  source: MediaSource;
  createdAt: string;
  originalContentType: string;
  originalFilename: string | null;
  thumbContentType: string;
  originalUrl: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
};

const normalizeDimension = (value: number | null | undefined) => (
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null
);

const normalizeAspectRatio = (width: number | null, height: number | null) => (
  width && height ? width / height : null
);

const normalizeDuration = (value: number | null | undefined) => (
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
);

/** Creates an empty day row if none exists. Runs inside the caller's batch, so the day
 * cannot be deleted by a concurrent clear between its creation and what links to it. */
function buildEnsureDayStatement(userId: string, dayDate: string, now: string): D1BatchStatement {
  return getDb().insert(days)
    .values({
      userId,
      date: dayDate,
      text: '',
      journalEntry: null,
      color: 'neutral',
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoNothing({ target: [days.userId, days.date] })
    .toSQL();
}

export async function listMediaForDay(userId: string, dayDate: string): Promise<DayMediaItem[]> {
  const db = getDb();

  const rows = await db
    .select({
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: dayMedia.createdAt,
      originalContentType: media.originalContentType,
      originalFilename: media.originalFilename,
      displayPathname: media.displayPathname,
      thumbContentType: media.thumbContentType,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(dayMedia)
    .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
    .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt))
    .all() as Array<{
    id: string;
    mediaKind: MediaKind;
    source: MediaSource;
    createdAt: string;
    originalContentType: string;
    originalFilename: string | null;
    displayPathname: string | null;
    thumbContentType: string;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  return rows.map((row) => {
    const width = normalizeDimension(row.originalWidth);
    const height = normalizeDimension(row.originalHeight);
    return {
      id: row.id,
      mediaKind: row.mediaKind,
      source: row.source,
      createdAt: row.createdAt,
      originalContentType: row.originalContentType,
      originalFilename: row.originalFilename ?? null,
      thumbContentType: row.thumbContentType,
      originalUrl: `/api/media/${row.id}/display`,
      thumbUrl: `/api/media/${row.id}/thumb`,
      width,
      height,
      aspectRatio: normalizeAspectRatio(width, height),
      durationMs: normalizeDuration(row.durationMs),
      posterTimeMs: normalizeDuration(row.posterTimeMs)
    };
  });
}

export type AttachDayMediaInput = {
  mediaId: string;
  mediaKind: MediaKind;
  originalFidelity?: 'source-preserved' | 'legacy-stored';
  /** Set when the stored original is not the picked bytes (lib/domain/media MEDIA_ORIGINAL_NORMALIZATIONS). */
  originalNormalization?: MediaOriginalNormalization | null;
  originalPathname: string;
  displayPathname?: string | null;
  thumbPathname: string;
  originalContentType: string;
  displayContentType?: string | null;
  thumbContentType: string;
  originalBytes?: number | null;
  displayBytes?: number | null;
  thumbBytes?: number | null;
  originalWidth?: number | null;
  originalHeight?: number | null;
  displayWidth?: number | null;
  displayHeight?: number | null;
  thumbWidth?: number | null;
  thumbHeight?: number | null;
  durationMs?: number | null;
  posterTimeMs?: number | null;
  source: MediaSource;
  originalFilename?: string | null;
};

export function buildMediaAllocationStatement(
  userId: string,
  input: AttachDayMediaInput,
  now: string
): D1BatchStatement {
  return {
    sql: `INSERT INTO media
      (user_id, id, media_kind, original_fidelity, original_pathname, display_pathname, thumb_pathname,
       original_content_type, display_content_type, thumb_content_type, original_bytes, display_bytes, thumb_bytes,
       original_width, original_height, display_width, display_height, thumb_width, thumb_height, duration_ms,
      poster_time_ms, source, original_filename, created_at, updated_at, original_normalization)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, id) DO NOTHING`,
    params: [
      userId,
      input.mediaId,
      input.mediaKind,
      input.originalFidelity ?? 'source-preserved',
      input.originalPathname,
      input.displayPathname ?? null,
      input.thumbPathname,
      input.originalContentType,
      input.displayContentType ?? null,
      input.thumbContentType,
      input.originalBytes ?? null,
      input.displayBytes ?? null,
      input.thumbBytes ?? null,
      normalizeDimension(input.originalWidth),
      normalizeDimension(input.originalHeight),
      normalizeDimension(input.displayWidth),
      normalizeDimension(input.displayHeight),
      normalizeDimension(input.thumbWidth),
      normalizeDimension(input.thumbHeight),
      normalizeDuration(input.durationMs),
      normalizeDuration(input.posterTimeMs),
      input.source,
      input.originalFilename ?? null,
      now,
      now,
      input.mediaKind === 'video' ? input.originalNormalization ?? null : null
    ]
  };
}

export async function attachMediaToDay(userId: string, dayDate: string, input: AttachDayMediaInput) {
  await assertContentWriteAccess(userId);
  const db = getDb();
  const now = nowIso();

  const [existingLink, countRow] = await Promise.all([
    db.select({ mediaId: dayMedia.mediaId })
      .from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate), eq(dayMedia.mediaId, input.mediaId)))
      .limit(1)
      .get(),
    db.select({ count: sql<number>`count(*)` })
      .from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
      .get()
  ]);
  const mediaCount = Math.max(0, Number(countRow?.count ?? 0));
  if (!existingLink && mediaCount >= MAX_DAY_MEDIA_ITEMS) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Media limit reached'
    });
  }

  const [maxRow] = await db
    .select({ maxOrder: sql<number | null>`max(${dayMedia.sortOrder})` })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)));

  const nextOrder = (maxRow?.maxOrder ?? -1) + 1;

  await recordStoredMediaItem({
    userId,
    mediaId: input.mediaId,
    originalPathname: input.originalPathname,
    originalBytes: input.originalBytes,
    displayPathname: input.displayPathname,
    displayBytes: input.displayBytes,
    thumbPathname: input.thumbPathname,
    thumbBytes: input.thumbBytes
  });
  await executeD1Batch([
    buildEnsureDayStatement(userId, dayDate, now),
    buildMediaAllocationStatement(userId, input, now),
    {
      sql: `INSERT OR IGNORE INTO day_media (user_id, day_date, media_id, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      params: [userId, dayDate, input.mediaId, nextOrder, now]
    }
  ]);
}

export async function getMediaRow(userId: string, mediaId: string) {
  const db = getDb();
  const row = await db
    .select()
    .from(media)
    .where(and(eq(media.userId, userId), eq(media.id, mediaId)))
    .get();
  return (row as any) ?? null;
}

/** The one definition of an empty day, as a conditional delete: a concurrent edit that adds
 * content (text, color, statuses, tags, habits or media) is never deleted by a stale
 * emptiness check. A non-neutral legacy color is the day's mood, so it counts as content.
 * Used alone here and as the last statement of a clearing save (appData.ts). */
export function buildEmptyDayDeleteStatement(userId: string, dayDate: string): D1BatchStatement {
  return {
    sql: `DELETE FROM days WHERE user_id=? AND date=?
      AND trim(coalesce(summary, ''))='' AND trim(coalesce(journal_entry, ''))=''
      AND coalesce(color, 'neutral')='neutral'
      AND coalesce(status_selections_json, '{}') IN ('{}', 'null', '')
      AND coalesce(tag_ids_json, '[]') IN ('[]', 'null', '')
      AND NOT EXISTS (SELECT 1 FROM day_media WHERE user_id=? AND day_date=?)
      AND NOT EXISTS (SELECT 1 FROM day_habits WHERE user_id=? AND day_date=?)`,
    params: [userId, dayDate, userId, dayDate, userId, dayDate]
  };
}

export async function maybeDeleteEmptyDay(userId: string, dayDate: string) {
  await executeD1Batch([buildEmptyDayDeleteStatement(userId, dayDate)]);
}

export async function detachMediaFromDay(userId: string, dayDate: string, mediaId: string) {
  const db = getDb();

  const [deleted = null] = await unlinkAndMarkOrphanMedia(userId, [mediaId], [
    db.delete(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate), eq(dayMedia.mediaId, mediaId)))
      .toSQL()
  ]);

  await maybeDeleteEmptyDay(userId, dayDate);

  return { deleted };
}

export async function reorderMediaForDay(userId: string, dayDate: string, mediaIds: string[]): Promise<DayMediaItem[]> {
  await assertContentWriteAccess(userId);
  const db = getDb();
  const current = await listMediaForDay(userId, dayDate);
  const currentIds = new Set(current.map((item) => item.id));
  const seen = new Set<string>();
  const requested = mediaIds.filter((id) => {
    if (!currentIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const finalOrder = [
    ...requested,
    ...current.map((item) => item.id).filter((id) => !seen.has(id))
  ];

  for (let index = 0; index < finalOrder.length; index += 1) {
    const mediaId = finalOrder[index]!;
    await db.update(dayMedia)
      .set({ sortOrder: index })
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate), eq(dayMedia.mediaId, mediaId)))
      .run();
  }

  return await listMediaForDay(userId, dayDate);
}
