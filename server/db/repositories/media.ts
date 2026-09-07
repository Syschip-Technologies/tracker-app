import { and, asc, eq, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '~~/server/db/client';
import { dayHabits, dayMedia, days, media, storyEventMedia, storyEventMediaDrafts, storyPhaseMedia } from '~~/server/db/schema';
import type { MediaKind } from '~~/lib/domain/media';
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media';
import { recordStoredMediaItem, deleteMediaStorageObject } from '~~/server/db/repositories/usage';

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

export async function ensureDayExists(userId: string, dayDate: string) {
  const db = getDb();
  const now = nowIso();
  await db.insert(days)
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
    .run();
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
      originalUrl: `/api/media/${row.id}`,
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
  originalPathname: string;
  thumbPathname: string;
  originalContentType: string;
  thumbContentType: string;
  originalBytes?: number | null;
  thumbBytes?: number | null;
  originalWidth?: number | null;
  originalHeight?: number | null;
  thumbWidth?: number | null;
  thumbHeight?: number | null;
  durationMs?: number | null;
  posterTimeMs?: number | null;
  source: MediaSource;
  originalFilename?: string | null;
};

export async function attachMediaToDay(userId: string, dayDate: string, input: AttachDayMediaInput) {
  const db = getDb();
  const now = nowIso();

  await ensureDayExists(userId, dayDate);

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

  await db.insert(media)
    .values({
      userId,
      id: input.mediaId,
      mediaKind: input.mediaKind,
      originalPathname: input.originalPathname,
      thumbPathname: input.thumbPathname,
      originalContentType: input.originalContentType,
      thumbContentType: input.thumbContentType,
      originalBytes: input.originalBytes ?? null,
      thumbBytes: input.thumbBytes ?? null,
      originalWidth: normalizeDimension(input.originalWidth),
      originalHeight: normalizeDimension(input.originalHeight),
      thumbWidth: normalizeDimension(input.thumbWidth),
      thumbHeight: normalizeDimension(input.thumbHeight),
      durationMs: normalizeDuration(input.durationMs),
      posterTimeMs: normalizeDuration(input.posterTimeMs),
      source: input.source,
      originalFilename: input.originalFilename ?? null,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [media.userId, media.id],
      set: {
        mediaKind: input.mediaKind,
        originalPathname: input.originalPathname,
        thumbPathname: input.thumbPathname,
        originalContentType: input.originalContentType,
        thumbContentType: input.thumbContentType,
        originalBytes: input.originalBytes ?? null,
        thumbBytes: input.thumbBytes ?? null,
        originalWidth: normalizeDimension(input.originalWidth),
        originalHeight: normalizeDimension(input.originalHeight),
        thumbWidth: normalizeDimension(input.thumbWidth),
        thumbHeight: normalizeDimension(input.thumbHeight),
        durationMs: normalizeDuration(input.durationMs),
        posterTimeMs: normalizeDuration(input.posterTimeMs),
        source: input.source,
        originalFilename: input.originalFilename ?? null,
        updatedAt: now
      }
    })
    .run();

  await db.insert(dayMedia)
    .values({
      userId,
      dayDate,
      mediaId: input.mediaId,
      sortOrder: nextOrder,
      createdAt: now
    })
    .onConflictDoNothing({ target: [dayMedia.userId, dayMedia.dayDate, dayMedia.mediaId] })
    .run();

  await recordStoredMediaItem({
    userId,
    mediaId: input.mediaId,
    originalPathname: input.originalPathname,
    originalBytes: input.originalBytes,
    thumbPathname: input.thumbPathname,
    thumbBytes: input.thumbBytes
  });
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

async function dayHasAnyMedia(userId: string, dayDate: string) {
  const db = getDb();
  const row = await db
    .select({ id: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
    .limit(1)
    .get();
  const typed = row as { id: string } | undefined;
  return !!typed?.id;
}

async function dayHasAnyHabits(userId: string, dayDate: string) {
  const db = getDb();
  const row = await db
    .select({ habitId: dayHabits.habitId })
    .from(dayHabits)
    .where(and(eq(dayHabits.userId, userId), eq(dayHabits.dayDate, dayDate)))
    .limit(1)
    .get();
  const typed = row as { habitId: string } | undefined;
  return !!typed?.habitId;
}

export async function maybeDeleteEmptyDay(userId: string, dayDate: string) {
  const db = getDb();
  const row = await db
    .select({
      text: days.text,
      journalEntry: days.journalEntry,
      color: days.color
    })
    .from(days)
    .where(and(eq(days.userId, userId), eq(days.date, dayDate)))
    .get();
  const typedRow = row as { text: string; journalEntry: string | null; color: string } | undefined;

  if (!typedRow) return;
  if (await dayHasAnyMedia(userId, dayDate)) return;
  if (await dayHasAnyHabits(userId, dayDate)) return;

  const textValue = (typedRow.text ?? '').trim();
  const journalValue = (typedRow.journalEntry ?? '').trim();
  const colorValue = typedRow.color ?? 'neutral';

  const hasContent = textValue.length > 0 || journalValue.length > 0 || colorValue !== 'neutral';
  if (hasContent) return;

  await db.delete(days).where(and(eq(days.userId, userId), eq(days.date, dayDate))).run();
}

export async function detachMediaFromDay(userId: string, dayDate: string, mediaId: string) {
  const db = getDb();

  await db
    .delete(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate), eq(dayMedia.mediaId, mediaId)))
    .run();

  const stillReferenced = await db
    .select({ id: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.mediaId, mediaId)))
    .limit(1)
    .get();
  const typedStillReferenced = stillReferenced as { id: string } | undefined;

  const stillReferencedByStoryEvent = await db
    .select({ id: storyEventMedia.mediaId })
    .from(storyEventMedia)
    .where(and(eq(storyEventMedia.userId, userId), eq(storyEventMedia.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  const stillReferencedByStoryPhase = await db
    .select({ id: storyPhaseMedia.mediaId })
    .from(storyPhaseMedia)
    .where(and(eq(storyPhaseMedia.userId, userId), eq(storyPhaseMedia.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  const stillReferencedByStoryDraft = await db
    .select({ id: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  let deleted: { originalPathname: string; thumbPathname: string } | null = null;
  if (!typedStillReferenced?.id && !stillReferencedByStoryEvent?.id && !stillReferencedByStoryPhase?.id && !stillReferencedByStoryDraft?.id) {
    const existing = await getMediaRow(userId, mediaId);
    if (existing) {
      deleted = { originalPathname: existing.originalPathname, thumbPathname: existing.thumbPathname };
      if (existing.originalPathname) {
        await deleteMediaStorageObject(userId, existing.originalPathname);
      }
      if (existing.thumbPathname) {
        await deleteMediaStorageObject(userId, existing.thumbPathname);
      }
    }
    await db.delete(media).where(and(eq(media.userId, userId), eq(media.id, mediaId))).run();
  }

  await maybeDeleteEmptyDay(userId, dayDate);

  return { deleted };
}

export async function reorderMediaForDay(userId: string, dayDate: string, mediaIds: string[]): Promise<DayMediaItem[]> {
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
