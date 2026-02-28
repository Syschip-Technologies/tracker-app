import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { dayHabits, dayMedia, days, media, milestoneEventMedia } from '~~/server/db/schema';

const nowIso = () => new Date().toISOString();

export type MediaSource = 'desktop' | 'phone';

export type DayMediaItem = {
  id: string;
  source: MediaSource;
  createdAt: string;
  originalContentType: string;
  thumbContentType: string;
  originalUrl: string;
  thumbUrl: string;
};

export type UpsertMediaInput = {
  mediaId: string;
  originalPathname: string;
  thumbPathname: string;
  originalContentType: string;
  thumbContentType: string;
  originalBytes?: number | null;
  thumbBytes?: number | null;
  source: MediaSource;
  originalFilename?: string | null;
};

type MediaRowShape = {
  id: string;
  source: MediaSource;
  createdAt: string;
  updatedAt: string;
  originalContentType: string;
  thumbContentType: string;
  originalFilename: string | null;
};

function toMediaItem(row: MediaRowShape) {
  return {
    id: row.id,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    originalContentType: row.originalContentType,
    thumbContentType: row.thumbContentType,
    originalFilename: row.originalFilename ?? null,
    originalUrl: `/api/media/${row.id}`,
    thumbUrl: `/api/media/${row.id}/thumb`
  };
}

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
      source: media.source,
      createdAt: dayMedia.createdAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType
    })
    .from(dayMedia)
    .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
    .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt))
    .all() as Array<{
    id: string;
    source: MediaSource;
    createdAt: string;
    originalContentType: string;
    thumbContentType: string;
  }>;

  return rows.map((row) => toMediaItem({
    ...row,
    updatedAt: row.createdAt,
    originalFilename: null
  }));
}

export type AttachDayMediaInput = UpsertMediaInput;

export async function upsertOwnedMedia(userId: string, input: UpsertMediaInput) {
  const db = getDb();
  const now = nowIso();

  await db.insert(media)
    .values({
      userId,
      id: input.mediaId,
      originalPathname: input.originalPathname,
      thumbPathname: input.thumbPathname,
      originalContentType: input.originalContentType,
      thumbContentType: input.thumbContentType,
      originalBytes: input.originalBytes ?? null,
      thumbBytes: input.thumbBytes ?? null,
      source: input.source,
      originalFilename: input.originalFilename ?? null,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [media.userId, media.id],
      set: {
        originalPathname: input.originalPathname,
        thumbPathname: input.thumbPathname,
        originalContentType: input.originalContentType,
        thumbContentType: input.thumbContentType,
        originalBytes: input.originalBytes ?? null,
        thumbBytes: input.thumbBytes ?? null,
        source: input.source,
        originalFilename: input.originalFilename ?? null,
        updatedAt: now
      }
    })
    .run();
}

export async function attachMediaToDay(userId: string, dayDate: string, input: AttachDayMediaInput) {
  const db = getDb();
  const now = nowIso();

  await ensureDayExists(userId, dayDate);

  const [maxRow] = await db
    .select({ maxOrder: sql<number | null>`max(${dayMedia.sortOrder})` })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)));

  const nextOrder = (maxRow?.maxOrder ?? -1) + 1;

  await upsertOwnedMedia(userId, input);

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

async function mediaHasAnyDayReference(userId: string, mediaId: string) {
  const db = getDb();
  const row = await db
    .select({ id: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.mediaId, mediaId)))
    .limit(1)
    .get();
  return !!(row as { id: string } | undefined)?.id;
}

async function mediaHasAnyMilestoneReference(userId: string, mediaId: string) {
  const db = getDb();
  const row = await db
    .select({ id: milestoneEventMedia.mediaId })
    .from(milestoneEventMedia)
    .where(and(eq(milestoneEventMedia.userId, userId), eq(milestoneEventMedia.mediaId, mediaId)))
    .limit(1)
    .get();
  return !!(row as { id: string } | undefined)?.id;
}

export async function deleteMediaIfUnreferenced(userId: string, mediaId: string) {
  if (await mediaHasAnyDayReference(userId, mediaId)) return { deleted: null };
  if (await mediaHasAnyMilestoneReference(userId, mediaId)) return { deleted: null };

  const existing = await getMediaRow(userId, mediaId);
  if (!existing) return { deleted: null };

  const db = getDb();
  await db.delete(media).where(and(eq(media.userId, userId), eq(media.id, mediaId))).run();

  return {
    deleted: {
      originalPathname: existing.originalPathname,
      thumbPathname: existing.thumbPathname
    }
  };
}

export async function listMediaLibrary(userId: string, options: { source?: 'journal'; limit?: number } = {}) {
  const db = getDb();
  const limit = Math.max(1, Math.min(120, Math.round(options.limit ?? 48)));

  const rows = await db
    .select({
      id: media.id,
      source: media.source,
      createdAt: media.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename
    })
    .from(dayMedia)
    .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
    .where(eq(dayMedia.userId, userId))
    .groupBy(
      media.id,
      media.source,
      media.createdAt,
      media.updatedAt,
      media.originalContentType,
      media.thumbContentType,
      media.originalFilename
    )
    .orderBy(desc(media.createdAt))
    .limit(limit)
    .all() as MediaRowShape[];

  return rows.map(toMediaItem);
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

  const { deleted } = await deleteMediaIfUnreferenced(userId, mediaId);

  await maybeDeleteEmptyDay(userId, dayDate);

  return { deleted };
}
