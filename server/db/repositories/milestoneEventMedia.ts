import { and, asc, eq, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '~~/server/db/client';
import { media, milestoneEventMedia, milestoneEvents } from '~~/server/db/schema';
import { milestoneEventMediaItemSchema, type MilestoneEventMediaItem } from '~~/lib/domain/milestones';
import {
  deleteMediaIfUnreferenced,
  getMediaRow,
  upsertOwnedMedia,
  type UpsertMediaInput
} from './media';

const nowIso = () => new Date().toISOString();

async function ensureEventExists(userId: string, eventId: string) {
  const db = getDb();
  const row = await db
    .select({ id: milestoneEvents.id })
    .from(milestoneEvents)
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (!row?.id) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }
}

function mapEventMediaRow(row: {
  id: string;
  source: 'desktop' | 'phone';
  createdAt: string;
  updatedAt: string;
  originalContentType: string;
  thumbContentType: string;
  originalFilename: string | null;
}): MilestoneEventMediaItem {
  return milestoneEventMediaItemSchema.parse({
    id: row.id,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    originalContentType: row.originalContentType,
    thumbContentType: row.thumbContentType,
    originalFilename: row.originalFilename ?? null,
    originalUrl: `/api/media/${row.id}`,
    thumbUrl: `/api/media/${row.id}/thumb`
  });
}

async function nextSortOrderForEvent(userId: string, eventId: string) {
  const db = getDb();
  const [row] = await db
    .select({ maxOrder: sql<number | null>`max(${milestoneEventMedia.sortOrder})` })
    .from(milestoneEventMedia)
    .where(and(eq(milestoneEventMedia.userId, userId), eq(milestoneEventMedia.eventId, eventId)));

  return (row?.maxOrder ?? -1) + 1;
}

async function linkMediaToEvent(userId: string, eventId: string, mediaId: string) {
  const db = getDb();
  const sortOrder = await nextSortOrderForEvent(userId, eventId);
  await db.insert(milestoneEventMedia)
    .values({
      userId,
      eventId,
      mediaId,
      sortOrder,
      createdAt: nowIso()
    })
    .onConflictDoNothing({ target: [milestoneEventMedia.userId, milestoneEventMedia.eventId, milestoneEventMedia.mediaId] })
    .run();
}

export async function listMediaForMilestoneEvent(userId: string, eventId: string): Promise<MilestoneEventMediaItem[]> {
  await ensureEventExists(userId, eventId);

  const db = getDb();
  const rows = await db
    .select({
      id: media.id,
      source: media.source,
      createdAt: milestoneEventMedia.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename
    })
    .from(milestoneEventMedia)
    .innerJoin(media, and(eq(milestoneEventMedia.userId, media.userId), eq(milestoneEventMedia.mediaId, media.id)))
    .where(and(eq(milestoneEventMedia.userId, userId), eq(milestoneEventMedia.eventId, eventId)))
    .orderBy(asc(milestoneEventMedia.sortOrder), asc(milestoneEventMedia.createdAt))
    .all() as Array<{
      id: string;
      source: 'desktop' | 'phone';
      createdAt: string;
      updatedAt: string;
      originalContentType: string;
      thumbContentType: string;
      originalFilename: string | null;
    }>;

  return rows.map(mapEventMediaRow);
}

export async function attachExistingMediaToMilestoneEvent(userId: string, eventId: string, mediaId: string) {
  await ensureEventExists(userId, eventId);
  const existing = await getMediaRow(userId, mediaId);
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Media not found' });
  }

  await linkMediaToEvent(userId, eventId, mediaId);
}

export async function attachUploadedMediaToMilestoneEvent(userId: string, eventId: string, input: UpsertMediaInput) {
  await ensureEventExists(userId, eventId);
  await upsertOwnedMedia(userId, input);
  await linkMediaToEvent(userId, eventId, input.mediaId);
}

export async function detachMediaFromMilestoneEvent(userId: string, eventId: string, mediaId: string) {
  await ensureEventExists(userId, eventId);
  const db = getDb();

  await db
    .delete(milestoneEventMedia)
    .where(and(
      eq(milestoneEventMedia.userId, userId),
      eq(milestoneEventMedia.eventId, eventId),
      eq(milestoneEventMedia.mediaId, mediaId)
    ))
    .run();

  return await deleteMediaIfUnreferenced(userId, mediaId);
}
