import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import { recordStoredMediaItem, deleteMediaStorageObject } from './usage';
import { dayMedia, media, storyBucketItems, storyEventMedia, storyEventMediaDrafts, storyEvents, storyPhaseMedia, storyPhases } from '../schema';
import {
  storyBucketItemCreateSchema,
  storyBucketItemSchema,
  storyBucketItemUpdateSchema,
  storyEventCreateSchema,
  storyEventMediaItemSchema,
  storyEventSchema,
  storyEventUpdateSchema,
  storyPhaseCreateSchema,
  storyPhaseSchema,
  storyPhaseUpdateSchema,
  storyPlanCreateSchema,
  storyPlanSchema,
  storyPlanUpdateSchema,
  type StoryBucketItem,
  type StoryBucketItemCreateInput,
  type StoryBucketItemUpdateInput,
  type StoryEvent,
  type StoryEventCreateInput,
  type StoryEventMediaItem,
  type StoryEventUpdateInput,
  type StoryPhase,
  type StoryPhaseCreateInput,
  type StoryPhaseUpdateInput,
  type StoryPlan,
  type StoryPlanCreateInput,
  type StoryPlanUpdateInput
} from '~~/lib/domain/story';
import type { MediaKind } from '~~/lib/domain/media';
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';
import { projectStoryDate, storyDateValueFromProjection, type StoryDatePrecision } from '~~/lib/domain/storyDates';

type StoryPhaseRow = InferSelectModel<typeof storyPhases>;
type StoryEventRow = InferSelectModel<typeof storyEvents>;
type StoryBucketItemRow = InferSelectModel<typeof storyBucketItems>;

const nowIso = () => new Date().toISOString();
const todayDateKey = () => new Date().toISOString().slice(0, 10);

function mapStoryPhaseConstraint(error: unknown): never {
  const parts: string[] = [];
  let curr: any = error;
  while (curr && parts.length < 5) {
    if (curr.message) parts.push(String(curr.message));
    curr = curr.cause;
  }
  const message = parts.join(' ') || String(error);

  if (message.includes('quota_exceeded:story_items')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Story items quota exceeded',
      data: {
        code: 'quota_exceeded',
        resource: 'story_items'
      }
    });
  }
  if (message.includes('story_phase_overlap')) {
    throw createError({ statusCode: 409, statusMessage: 'More than 3 phases would overlap' });
  }
  if (message.includes('story_phase_dense_boundary')) {
    throw createError({ statusCode: 409, statusMessage: 'Too many exact phase boundaries are close together' });
  }
  throw error;
}

type DeletedMediaPaths = { originalPathname: string; thumbPathname: string } | null;

type AttachStoryEventMediaInput = {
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
  source: 'desktop' | 'phone';
  originalFilename?: string | null;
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

function mapPhase(row: StoryPhaseRow, mediaItems: StoryEventMediaItem[] = []): StoryPhase {
  return storyPhaseSchema.parse({
    id: row.id,
    title: row.title,
    startDate: row.startDate,
    startDatePrecision: row.startDatePrecision ?? 'day',
    startDateApproximate: row.startDateApproximate ?? false,
    endDate: row.endDate ?? null,
    endDatePrecision: row.endDate ? (row.endDatePrecision ?? 'day') : null,
    endDateApproximate: row.endDate ? (row.endDateApproximate ?? false) : false,
    categoryId: row.categoryId ?? null,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    media: mediaItems,
    sortOrder: row.sortOrder ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function mapEvent(row: StoryEventRow, mediaItems: StoryEventMediaItem[] = []): StoryEvent {
  return storyEventSchema.parse({
    id: row.id,
    title: row.title,
    eventDate: row.eventDate,
    eventDatePrecision: row.eventDatePrecision ?? 'day',
    eventDateApproximate: row.eventDateApproximate ?? false,
    categoryId: row.categoryId ?? null,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    media: mediaItems,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function mapBucketItem(row: StoryBucketItemRow): StoryBucketItem {
  return storyBucketItemSchema.parse({
    id: row.id,
    title: row.title,
    targetDate: row.targetDate ?? null,
    status: row.status ?? 'planned',
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

async function ensureEventExists(userId: string, eventId: string) {
  const db = getDb();
  const row = await db
    .select({ id: storyEvents.id })
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (!row?.id) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }
}

async function ensurePhaseExists(userId: string, phaseId: string) {
  const db = getDb();
  const row = await db
    .select({ id: storyPhases.id })
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (!row?.id) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }
}

function mapEventMediaRow(row: {
  id: string;
  mediaKind: MediaKind;
  source: 'desktop' | 'phone';
  createdAt: string;
  updatedAt: string;
  originalContentType: string;
  thumbContentType: string;
  originalFilename: string | null;
  originalWidth: number | null;
  originalHeight: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
}): StoryEventMediaItem {
  const width = normalizeDimension(row.originalWidth);
  const height = normalizeDimension(row.originalHeight);
  return storyEventMediaItemSchema.parse({
    id: row.id,
    mediaKind: row.mediaKind ?? 'image',
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    originalContentType: row.originalContentType,
    thumbContentType: row.thumbContentType,
    originalFilename: row.originalFilename ?? null,
    originalUrl: `/api/media/${row.id}`,
    thumbUrl: `/api/media/${row.id}/thumb`,
    width,
    height,
    aspectRatio: normalizeAspectRatio(width, height),
    durationMs: normalizeDuration(row.durationMs),
    posterTimeMs: normalizeDuration(row.posterTimeMs)
  });
}

async function nextSortOrderForEvent(userId: string, eventId: string) {
  const db = getDb();
  const [row] = await db
    .select({ maxOrder: sql<number | null>`max(${storyEventMedia.sortOrder})` })
    .from(storyEventMedia)
    .where(and(eq(storyEventMedia.userId, userId), eq(storyEventMedia.eventId, eventId)));

  return (row?.maxOrder ?? -1) + 1;
}

async function nextSortOrderForPhase(userId: string, phaseId: string) {
  const db = getDb();
  const [row] = await db
    .select({ maxOrder: sql<number | null>`max(${storyPhaseMedia.sortOrder})` })
    .from(storyPhaseMedia)
    .where(and(eq(storyPhaseMedia.userId, userId), eq(storyPhaseMedia.phaseId, phaseId)));

  return (row?.maxOrder ?? -1) + 1;
}

async function maybeDeleteOrphanMedia(userId: string, mediaId: string): Promise<DeletedMediaPaths> {
  const db = getDb();

  const stillReferencedByDay = await db
    .select({ id: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (stillReferencedByDay?.id) return null;

  const stillReferencedByStoryEvent = await db
    .select({ id: storyEventMedia.mediaId })
    .from(storyEventMedia)
    .where(and(eq(storyEventMedia.userId, userId), eq(storyEventMedia.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (stillReferencedByStoryEvent?.id) return null;

  const stillReferencedByStoryPhase = await db
    .select({ id: storyPhaseMedia.mediaId })
    .from(storyPhaseMedia)
    .where(and(eq(storyPhaseMedia.userId, userId), eq(storyPhaseMedia.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (stillReferencedByStoryPhase?.id) return null;

  const stillReferencedByStoryDraft = await db
    .select({ id: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.mediaId, mediaId)))
    .limit(1)
    .get() as { id: string } | undefined;

  if (stillReferencedByStoryDraft?.id) return null;

  const existing = await db
    .select({
      originalPathname: media.originalPathname,
      thumbPathname: media.thumbPathname
    })
    .from(media)
    .where(and(eq(media.userId, userId), eq(media.id, mediaId)))
    .get() as { originalPathname: string; thumbPathname: string } | undefined;

  await db
    .delete(media)
    .where(and(eq(media.userId, userId), eq(media.id, mediaId)))
    .run();

  if (!existing) return null;

  if (existing.originalPathname) {
    await deleteMediaStorageObject(userId, existing.originalPathname);
  }
  if (existing.thumbPathname) {
    await deleteMediaStorageObject(userId, existing.thumbPathname);
  }

  return { originalPathname: existing.originalPathname, thumbPathname: existing.thumbPathname };
}

export async function listPhases(userId: string): Promise<StoryPhase[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(storyPhases)
    .where(eq(storyPhases.userId, userId))
    .orderBy(asc(storyPhases.sortOrder), asc(storyPhases.startDate), asc(storyPhases.title))
    .all()) as StoryPhaseRow[];

  if (!rows.length) return [];

  const mediaRows = await db
    .select({
      phaseId: storyPhaseMedia.phaseId,
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: storyPhaseMedia.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(storyPhaseMedia)
    .innerJoin(media, and(eq(storyPhaseMedia.userId, media.userId), eq(storyPhaseMedia.mediaId, media.id)))
    .where(eq(storyPhaseMedia.userId, userId))
    .orderBy(asc(storyPhaseMedia.phaseId), asc(storyPhaseMedia.sortOrder), asc(storyPhaseMedia.createdAt))
    .all() as Array<{
    phaseId: string;
    id: string;
    mediaKind: MediaKind;
    source: 'desktop' | 'phone';
    createdAt: string;
    updatedAt: string;
    originalContentType: string;
    thumbContentType: string;
    originalFilename: string | null;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  const mediaByPhaseId = new Map<string, StoryEventMediaItem[]>();
  for (const row of mediaRows) {
    const list = mediaByPhaseId.get(row.phaseId) ?? [];
    list.push(mapEventMediaRow(row));
    mediaByPhaseId.set(row.phaseId, list);
  }

  return rows.map((row) => mapPhase(row, mediaByPhaseId.get(row.id) ?? []));
}

export async function createPhase(userId: string, input: StoryPhaseCreateInput): Promise<StoryPhase> {
  const payload = storyPhaseCreateSchema.parse(input ?? {});
  const title = payload.title;
  const startDatePrecision = payload.startDatePrecision ?? 'day';
  const startDate = projectStoryDate({ value: storyDateValueFromProjection(payload.startDate, startDatePrecision), precision: startDatePrecision, approximate: payload.startDateApproximate ?? false }, 'start');
  const endDatePrecision = payload.endDate ? (payload.endDatePrecision ?? 'day') : null;
  const endDate = payload.endDate && endDatePrecision
    ? projectStoryDate({ value: storyDateValueFromProjection(payload.endDate, endDatePrecision), precision: endDatePrecision, approximate: payload.endDateApproximate ?? false }, 'end', todayDateKey())
    : null;
  if (startDate > todayDateKey()) throw createError({ statusCode: 400, statusMessage: 'A Story phase cannot start in the future' });
  if (endDate && endDate < startDate) throw createError({ statusCode: 400, statusMessage: 'Phase end date cannot be before start date' });

  const db = getDb();
  const existingPhases = await listPhases(userId);
  const phaseRules = evaluateStoryPhaseRules({
    phases: existingPhases,
    draft: {
      startDate,
      startDatePrecision,
      startDateApproximate: payload.startDateApproximate ?? false,
      endDate,
      endDatePrecision,
      endDateApproximate: endDate ? (payload.endDateApproximate ?? false) : false
    },
    todayDate: todayDateKey()
  });
  if (phaseRules.blockingMessage) {
    throw createError({ statusCode: 400, statusMessage: phaseRules.blockingMessage });
  }

  let sortOrder = typeof payload.sortOrder === 'number' ? payload.sortOrder : null;
  if (sortOrder === null) {
    const row = (await db
      .select({ max: sql<number>`max(${storyPhases.sortOrder})` })
      .from(storyPhases)
      .where(eq(storyPhases.userId, userId))
      .get()) as { max: number | null } | undefined;
    sortOrder = (row?.max ?? -1) + 1;
  }

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    startDate,
    startDatePrecision,
    startDateApproximate: payload.startDateApproximate ?? false,
    endDate,
    endDatePrecision,
    endDateApproximate: endDate ? (payload.endDateApproximate ?? false) : false,
    categoryId: payload.categoryId ?? null,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    sortOrder,
    createdAt,
    updatedAt
  } satisfies typeof storyPhases.$inferInsert;

  try {
    await db.insert(storyPhases).values(insert).run();
  } catch (error) {
    mapStoryPhaseConstraint(error);
  }

  return mapPhase(insert as unknown as StoryPhaseRow, []);
}

export async function updatePhase(userId: string, phaseId: string, patch: StoryPhaseUpdateInput): Promise<StoryPhase> {
  const payload = storyPhaseUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const existingRow = (await db
    .select()
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .get()) as StoryPhaseRow | undefined;

  if (!existingRow) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }

  const hasStartDatePatch = payload.startDate !== undefined || payload.startDatePrecision !== undefined || payload.startDateApproximate !== undefined;
  const hasEndDatePatch = payload.endDate !== undefined || payload.endDatePrecision !== undefined || payload.endDateApproximate !== undefined;
  const startDateChanged = payload.startDate !== undefined && payload.startDate !== existingRow.startDate;
  const nextStartPrecision = (payload.startDatePrecision ?? (startDateChanged ? 'day' : existingRow.startDatePrecision)) as StoryDatePrecision;
  const nextStartApproximate = payload.startDateApproximate ?? (startDateChanged ? false : existingRow.startDateApproximate);
  const nextStartDate = payload.startDate !== undefined || payload.startDatePrecision !== undefined
    ? projectStoryDate({
        value: storyDateValueFromProjection(payload.startDate ?? existingRow.startDate, nextStartPrecision),
        precision: nextStartPrecision,
        approximate: nextStartApproximate
      }, 'start')
    : existingRow.startDate;
  const rawEndDate = payload.endDate === undefined ? existingRow.endDate : payload.endDate;
  const endDateChanged = payload.endDate !== undefined && payload.endDate !== existingRow.endDate;
  const nextEndPrecision = rawEndDate ? ((payload.endDatePrecision ?? (endDateChanged ? 'day' : existingRow.endDatePrecision) ?? 'day') as StoryDatePrecision) : null;
  const nextEndApproximate = rawEndDate ? (payload.endDateApproximate ?? (endDateChanged ? false : existingRow.endDateApproximate)) : false;
  const nextEndDate = rawEndDate && nextEndPrecision
    ? projectStoryDate({
        value: storyDateValueFromProjection(rawEndDate, nextEndPrecision),
        precision: nextEndPrecision,
        approximate: nextEndApproximate
      }, 'end', todayDateKey())
    : null;
  if (rawEndDate === null && (payload.endDatePrecision !== undefined || payload.endDateApproximate !== undefined)) {
    throw createError({ statusCode: 400, statusMessage: 'Ongoing phases cannot have end date metadata' });
  }
  if (rawEndDate !== null && !nextEndPrecision) {
    throw createError({ statusCode: 400, statusMessage: 'Ended phases require date precision' });
  }
  if (nextStartDate > todayDateKey()) throw createError({ statusCode: 400, statusMessage: 'A Story phase cannot start in the future' });
  if (nextEndDate && nextEndDate < nextStartDate) throw createError({ statusCode: 400, statusMessage: 'Phase end date cannot be before start date' });

  if (hasStartDatePatch || hasEndDatePatch) {
    const existingPhases = await listPhases(userId);
    const phaseRules = evaluateStoryPhaseRules({
      phases: existingPhases,
      phaseId,
      draft: {
        startDate: nextStartDate,
        startDatePrecision: nextStartPrecision,
        startDateApproximate: nextStartApproximate,
        endDate: nextEndDate,
        endDatePrecision: nextEndPrecision,
        endDateApproximate: nextEndApproximate
      },
      todayDate: todayDateKey()
    });
    if (phaseRules.blockingMessage) {
      throw createError({ statusCode: 400, statusMessage: phaseRules.blockingMessage });
    }
  }

  const updatedAt = nowIso();
  try {
    await db
      .update(storyPhases)
      .set({
        title: payload.title,
        startDate: hasStartDatePatch ? nextStartDate : undefined,
        startDatePrecision: hasStartDatePatch ? nextStartPrecision : undefined,
        startDateApproximate: hasStartDatePatch ? nextStartApproximate : undefined,
        endDate: hasEndDatePatch ? nextEndDate : undefined,
        endDatePrecision: hasEndDatePatch ? nextEndPrecision : undefined,
        endDateApproximate: hasEndDatePatch ? nextEndApproximate : undefined,
        categoryId: payload.categoryId === undefined ? undefined : payload.categoryId,
        colorKey: payload.colorKey,
        description: payload.description === undefined ? undefined : (payload.description ?? null),
        sortOrder: payload.sortOrder,
        updatedAt
      })
      .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
      .run();
  } catch (error) {
    mapStoryPhaseConstraint(error);
  }

  const row = (await db
    .select()
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .get()) as StoryPhaseRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }
  const mediaItems = await listMediaForPhase(userId, row.id);
  return mapPhase(row, mediaItems);
}

export async function deletePhase(userId: string, phaseId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .run();
}

export async function listMediaForEvent(userId: string, eventId: string): Promise<StoryEventMediaItem[]> {
  await ensureEventExists(userId, eventId);

  const db = getDb();
  const rows = await db
    .select({
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: storyEventMedia.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(storyEventMedia)
    .innerJoin(media, and(eq(storyEventMedia.userId, media.userId), eq(storyEventMedia.mediaId, media.id)))
    .where(and(eq(storyEventMedia.userId, userId), eq(storyEventMedia.eventId, eventId)))
    .orderBy(asc(storyEventMedia.sortOrder), asc(storyEventMedia.createdAt))
    .all() as Array<{
    id: string;
    mediaKind: MediaKind;
    source: 'desktop' | 'phone';
    createdAt: string;
    updatedAt: string;
    originalContentType: string;
    thumbContentType: string;
    originalFilename: string | null;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  return rows.map(mapEventMediaRow);
}

export async function attachMediaToEvent(
  userId: string,
  eventId: string,
  input: AttachStoryEventMediaInput
): Promise<StoryEventMediaItem[]> {
  await ensureEventExists(userId, eventId);

  const db = getDb();
  const now = nowIso();
  const sortOrder = await nextSortOrderForEvent(userId, eventId);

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

  await db.insert(storyEventMedia)
    .values({
      userId,
      eventId,
      mediaId: input.mediaId,
      sortOrder,
      createdAt: now
    })
    .onConflictDoNothing({ target: [storyEventMedia.userId, storyEventMedia.eventId, storyEventMedia.mediaId] })
    .run();

  await recordStoredMediaItem({
    userId,
    mediaId: input.mediaId,
    originalPathname: input.originalPathname,
    originalBytes: input.originalBytes,
    thumbPathname: input.thumbPathname,
    thumbBytes: input.thumbBytes
  });

  return await listMediaForEvent(userId, eventId);
}

export async function reorderMediaForEvent(userId: string, eventId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  await ensureEventExists(userId, eventId);
  const db = getDb();
  const current = await listMediaForEvent(userId, eventId);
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
    await db.update(storyEventMedia)
      .set({ sortOrder: index })
      .where(and(
        eq(storyEventMedia.userId, userId),
        eq(storyEventMedia.eventId, eventId),
        eq(storyEventMedia.mediaId, mediaId)
      ))
      .run();
  }

  return await listMediaForEvent(userId, eventId);
}

export async function listMediaForPhase(userId: string, phaseId: string): Promise<StoryEventMediaItem[]> {
  await ensurePhaseExists(userId, phaseId);

  const db = getDb();
  const rows = await db
    .select({
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: storyPhaseMedia.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(storyPhaseMedia)
    .innerJoin(media, and(eq(storyPhaseMedia.userId, media.userId), eq(storyPhaseMedia.mediaId, media.id)))
    .where(and(eq(storyPhaseMedia.userId, userId), eq(storyPhaseMedia.phaseId, phaseId)))
    .orderBy(asc(storyPhaseMedia.sortOrder), asc(storyPhaseMedia.createdAt))
    .all() as Array<{
    id: string;
    mediaKind: MediaKind;
    source: 'desktop' | 'phone';
    createdAt: string;
    updatedAt: string;
    originalContentType: string;
    thumbContentType: string;
    originalFilename: string | null;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  return rows.map(mapEventMediaRow);
}

export async function attachMediaToPhase(
  userId: string,
  phaseId: string,
  input: AttachStoryEventMediaInput
): Promise<StoryEventMediaItem[]> {
  await ensurePhaseExists(userId, phaseId);

  const db = getDb();
  const now = nowIso();
  const sortOrder = await nextSortOrderForPhase(userId, phaseId);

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

  await db.insert(storyPhaseMedia)
    .values({
      userId,
      phaseId,
      mediaId: input.mediaId,
      sortOrder,
      createdAt: now
    })
    .onConflictDoNothing({ target: [storyPhaseMedia.userId, storyPhaseMedia.phaseId, storyPhaseMedia.mediaId] })
    .run();

  await recordStoredMediaItem({
    userId,
    mediaId: input.mediaId,
    originalPathname: input.originalPathname,
    originalBytes: input.originalBytes,
    thumbPathname: input.thumbPathname,
    thumbBytes: input.thumbBytes
  });

  return await listMediaForPhase(userId, phaseId);
}

export async function reorderMediaForPhase(userId: string, phaseId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  await ensurePhaseExists(userId, phaseId);
  const db = getDb();
  const current = await listMediaForPhase(userId, phaseId);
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
    await db.update(storyPhaseMedia)
      .set({ sortOrder: index })
      .where(and(
        eq(storyPhaseMedia.userId, userId),
        eq(storyPhaseMedia.phaseId, phaseId),
        eq(storyPhaseMedia.mediaId, mediaId)
      ))
      .run();
  }

  return await listMediaForPhase(userId, phaseId);
}

async function nextSortOrderForDraft(userId: string, draftId: string) {
  const db = getDb();
  const [row] = await db
    .select({ maxOrder: sql<number | null>`max(${storyEventMediaDrafts.sortOrder})` })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)));

  return (row?.maxOrder ?? -1) + 1;
}

export async function listMediaForEventDraft(userId: string, draftId: string): Promise<StoryEventMediaItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: storyEventMediaDrafts.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(storyEventMediaDrafts)
    .innerJoin(media, and(eq(storyEventMediaDrafts.userId, media.userId), eq(storyEventMediaDrafts.mediaId, media.id)))
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .orderBy(asc(storyEventMediaDrafts.sortOrder), asc(storyEventMediaDrafts.createdAt))
    .all() as Array<{
    id: string;
    mediaKind: MediaKind;
    source: 'desktop' | 'phone';
    createdAt: string;
    updatedAt: string;
    originalContentType: string;
    thumbContentType: string;
    originalFilename: string | null;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  return rows.map(mapEventMediaRow);
}

export async function attachMediaToEventDraft(
  userId: string,
  draftId: string,
  input: AttachStoryEventMediaInput
): Promise<StoryEventMediaItem[]> {
  const db = getDb();
  const now = nowIso();
  const sortOrder = await nextSortOrderForDraft(userId, draftId);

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

  await db.insert(storyEventMediaDrafts)
    .values({
      userId,
      draftId,
      mediaId: input.mediaId,
      sortOrder,
      createdAt: now
    })
    .onConflictDoNothing({ target: [storyEventMediaDrafts.userId, storyEventMediaDrafts.draftId, storyEventMediaDrafts.mediaId] })
    .run();

  await recordStoredMediaItem({
    userId,
    mediaId: input.mediaId,
    originalPathname: input.originalPathname,
    originalBytes: input.originalBytes,
    thumbPathname: input.thumbPathname,
    thumbBytes: input.thumbBytes
  });

  return await listMediaForEventDraft(userId, draftId);
}

export async function reorderMediaForEventDraft(userId: string, draftId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  const db = getDb();
  const current = await listMediaForEventDraft(userId, draftId);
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
    await db.update(storyEventMediaDrafts)
      .set({ sortOrder: index })
      .where(and(
        eq(storyEventMediaDrafts.userId, userId),
        eq(storyEventMediaDrafts.draftId, draftId),
        eq(storyEventMediaDrafts.mediaId, mediaId)
      ))
      .run();
  }

  return await listMediaForEventDraft(userId, draftId);
}

export async function attachEventDraftMediaToEvent(
  userId: string,
  draftId: string,
  eventId: string
): Promise<StoryEventMediaItem[]> {
  await ensureEventExists(userId, eventId);
  const db = getDb();
  const rows = await db
    .select({ mediaId: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .orderBy(asc(storyEventMediaDrafts.sortOrder), asc(storyEventMediaDrafts.createdAt))
    .all() as Array<{ mediaId: string }>;
  const selectedMediaIds = rows.map((row) => row.mediaId);

  for (const row of rows) {
    const sortOrder = await nextSortOrderForEvent(userId, eventId);
    await db.insert(storyEventMedia)
      .values({
        userId,
        eventId,
        mediaId: row.mediaId,
        sortOrder,
        createdAt: nowIso()
      })
      .onConflictDoNothing({ target: [storyEventMedia.userId, storyEventMedia.eventId, storyEventMedia.mediaId] })
      .run();
  }

  if (selectedMediaIds.length > 0) {
    await db
      .delete(storyEventMediaDrafts)
      .where(and(
        eq(storyEventMediaDrafts.userId, userId),
        eq(storyEventMediaDrafts.draftId, draftId),
        inArray(storyEventMediaDrafts.mediaId, selectedMediaIds)
      ))
      .run();
  }

  return await listMediaForEvent(userId, eventId);
}

export async function attachEventDraftMediaToPhase(
  userId: string,
  draftId: string,
  phaseId: string
): Promise<StoryEventMediaItem[]> {
  await ensurePhaseExists(userId, phaseId);
  const db = getDb();
  const rows = await db
    .select({ mediaId: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .orderBy(asc(storyEventMediaDrafts.sortOrder), asc(storyEventMediaDrafts.createdAt))
    .all() as Array<{ mediaId: string }>;
  const selectedMediaIds = rows.map((row) => row.mediaId);

  for (const row of rows) {
    const sortOrder = await nextSortOrderForPhase(userId, phaseId);
    await db.insert(storyPhaseMedia)
      .values({
        userId,
        phaseId,
        mediaId: row.mediaId,
        sortOrder,
        createdAt: nowIso()
      })
      .onConflictDoNothing({ target: [storyPhaseMedia.userId, storyPhaseMedia.phaseId, storyPhaseMedia.mediaId] })
      .run();
  }

  if (selectedMediaIds.length > 0) {
    await db
      .delete(storyEventMediaDrafts)
      .where(and(
        eq(storyEventMediaDrafts.userId, userId),
        eq(storyEventMediaDrafts.draftId, draftId),
        inArray(storyEventMediaDrafts.mediaId, selectedMediaIds)
      ))
      .run();
  }

  return await listMediaForPhase(userId, phaseId);
}

export async function detachMediaFromEventDraft(
  userId: string,
  draftId: string,
  mediaId: string
): Promise<{ items: StoryEventMediaItem[]; deleted: DeletedMediaPaths }> {
  const db = getDb();
  await db
    .delete(storyEventMediaDrafts)
    .where(and(
      eq(storyEventMediaDrafts.userId, userId),
      eq(storyEventMediaDrafts.draftId, draftId),
      eq(storyEventMediaDrafts.mediaId, mediaId)
    ))
    .run();

  const deleted = await maybeDeleteOrphanMedia(userId, mediaId);
  const items = await listMediaForEventDraft(userId, draftId);
  return { items, deleted };
}

export async function discardEventMediaDraft(userId: string, draftId: string): Promise<DeletedMediaPaths[]> {
  const db = getDb();
  const rows = await db
    .select({ mediaId: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .all() as Array<{ mediaId: string }>;

  await db
    .delete(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .run();

  const deleted: DeletedMediaPaths[] = [];
  for (const row of rows) {
    deleted.push(await maybeDeleteOrphanMedia(userId, row.mediaId));
  }
  return deleted;
}

export async function detachMediaFromEvent(
  userId: string,
  eventId: string,
  mediaId: string
): Promise<{ items: StoryEventMediaItem[]; deleted: DeletedMediaPaths }> {
  await ensureEventExists(userId, eventId);
  const db = getDb();

  await db
    .delete(storyEventMedia)
    .where(and(
      eq(storyEventMedia.userId, userId),
      eq(storyEventMedia.eventId, eventId),
      eq(storyEventMedia.mediaId, mediaId)
    ))
    .run();

  const deleted = await maybeDeleteOrphanMedia(userId, mediaId);
  const items = await listMediaForEvent(userId, eventId);
  return { items, deleted };
}

export async function detachMediaFromPhase(
  userId: string,
  phaseId: string,
  mediaId: string
): Promise<{ items: StoryEventMediaItem[]; deleted: DeletedMediaPaths }> {
  await ensurePhaseExists(userId, phaseId);
  const db = getDb();

  await db
    .delete(storyPhaseMedia)
    .where(and(
      eq(storyPhaseMedia.userId, userId),
      eq(storyPhaseMedia.phaseId, phaseId),
      eq(storyPhaseMedia.mediaId, mediaId)
    ))
    .run();

  const deleted = await maybeDeleteOrphanMedia(userId, mediaId);
  const items = await listMediaForPhase(userId, phaseId);
  return { items, deleted };
}

export async function listEvents(userId: string): Promise<StoryEvent[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(storyEvents)
    .where(eq(storyEvents.userId, userId))
    .orderBy(asc(storyEvents.eventDate), asc(storyEvents.title))
    .all()) as StoryEventRow[];

  if (!rows.length) return [];

  const mediaRows = await db
    .select({
      eventId: storyEventMedia.eventId,
      id: media.id,
      mediaKind: media.mediaKind,
      source: media.source,
      createdAt: storyEventMedia.createdAt,
      updatedAt: media.updatedAt,
      originalContentType: media.originalContentType,
      thumbContentType: media.thumbContentType,
      originalFilename: media.originalFilename,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs,
      posterTimeMs: media.posterTimeMs
    })
    .from(storyEventMedia)
    .innerJoin(media, and(eq(storyEventMedia.userId, media.userId), eq(storyEventMedia.mediaId, media.id)))
    .where(eq(storyEventMedia.userId, userId))
    .orderBy(asc(storyEventMedia.eventId), asc(storyEventMedia.sortOrder), asc(storyEventMedia.createdAt))
    .all() as Array<{
    eventId: string;
    id: string;
    mediaKind: MediaKind;
    source: 'desktop' | 'phone';
    createdAt: string;
    updatedAt: string;
    originalContentType: string;
    thumbContentType: string;
    originalFilename: string | null;
    originalWidth: number | null;
    originalHeight: number | null;
    durationMs: number | null;
    posterTimeMs: number | null;
  }>;

  const mediaByEventId = new Map<string, StoryEventMediaItem[]>();
  for (const row of mediaRows) {
    const list = mediaByEventId.get(row.eventId) ?? [];
    list.push(mapEventMediaRow(row));
    mediaByEventId.set(row.eventId, list);
  }

  return rows.map((row) => mapEvent(row, mediaByEventId.get(row.id) ?? []));
}

export async function createEvent(userId: string, input: StoryEventCreateInput): Promise<StoryEvent> {
  const payload = storyEventCreateSchema.parse(input ?? {});
  const title = payload.title;
  const eventDatePrecision = payload.eventDatePrecision ?? 'day';
  const eventDate = projectStoryDate({ value: storyDateValueFromProjection(payload.eventDate, eventDatePrecision), precision: eventDatePrecision, approximate: payload.eventDateApproximate ?? false }, 'event');
  if (eventDate > todayDateKey()) throw createError({ statusCode: 400, statusMessage: 'A Story memory cannot be in the future' });

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    eventDate,
    eventDatePrecision,
    eventDateApproximate: payload.eventDateApproximate ?? false,
    category: 'none',
    categoryId: payload.categoryId ?? null,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    createdAt,
    updatedAt
  } satisfies typeof storyEvents.$inferInsert;

  const db = getDb();
  try {
    await db.insert(storyEvents).values(insert).run();
  } catch (error) {
    mapStoryPhaseConstraint(error);
  }

  return mapEvent(insert as unknown as StoryEventRow, []);
}

export async function updateEvent(userId: string, eventId: string, patch: StoryEventUpdateInput): Promise<StoryEvent> {
  const payload = storyEventUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();
  const existing = await db
    .select({ eventDate: storyEvents.eventDate, eventDatePrecision: storyEvents.eventDatePrecision, eventDateApproximate: storyEvents.eventDateApproximate })
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .get() as { eventDate: string; eventDatePrecision: string; eventDateApproximate: boolean } | undefined;
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }
  const hasDatePatch = payload.eventDate !== undefined || payload.eventDatePrecision !== undefined || payload.eventDateApproximate !== undefined;
  const eventDateChanged = payload.eventDate !== undefined && payload.eventDate !== existing.eventDate;
  const nextPrecision = (payload.eventDatePrecision ?? (eventDateChanged ? 'day' : existing.eventDatePrecision)) as StoryDatePrecision;
  const nextApproximate = payload.eventDateApproximate ?? (eventDateChanged ? false : existing.eventDateApproximate);
  const nextEventDate = hasDatePatch
    ? projectStoryDate({
        value: storyDateValueFromProjection(payload.eventDate ?? existing.eventDate, nextPrecision),
        precision: nextPrecision,
        approximate: nextApproximate
      }, 'event')
    : existing.eventDate;
  if (nextEventDate > todayDateKey()) throw createError({ statusCode: 400, statusMessage: 'A Story memory cannot be in the future' });

  await db
    .update(storyEvents)
    .set({
      title: payload.title,
      eventDate: hasDatePatch ? nextEventDate : undefined,
      eventDatePrecision: hasDatePatch ? nextPrecision : undefined,
      eventDateApproximate: hasDatePatch ? nextApproximate : undefined,
      categoryId: payload.categoryId === undefined ? undefined : payload.categoryId,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      updatedAt
    })
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .run();

  const row = (await db
    .select()
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .get()) as StoryEventRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }

  const mediaItems = await listMediaForEvent(userId, row.id);
  return mapEvent(row, mediaItems);
}

export async function deleteEvent(userId: string, eventId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .run();
}

export async function listBucketItems(userId: string): Promise<StoryBucketItem[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(storyBucketItems)
    .where(eq(storyBucketItems.userId, userId))
    .orderBy(asc(storyBucketItems.targetDate), asc(storyBucketItems.title))
    .all()) as StoryBucketItemRow[];

  return rows.map(mapBucketItem);
}

export async function createBucketItem(userId: string, input: StoryBucketItemCreateInput): Promise<StoryBucketItem> {
  const payload = storyBucketItemCreateSchema.parse(input ?? {});
  const title = payload.title;

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    targetDate: payload.targetDate ?? null,
    status: payload.status ?? 'planned',
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    createdAt,
    updatedAt
  } satisfies typeof storyBucketItems.$inferInsert;

  const db = getDb();
  await db.insert(storyBucketItems).values(insert).run();

  return mapBucketItem(insert as unknown as StoryBucketItemRow);
}

export async function updateBucketItem(userId: string, itemId: string, patch: StoryBucketItemUpdateInput): Promise<StoryBucketItem> {
  const payload = storyBucketItemUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(storyBucketItems)
    .set({
      title: payload.title,
      targetDate: payload.targetDate === undefined ? undefined : (payload.targetDate ?? null),
      status: payload.status,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      updatedAt
    })
    .where(and(eq(storyBucketItems.userId, userId), eq(storyBucketItems.id, itemId)))
    .run();

  const row = (await db
    .select()
    .from(storyBucketItems)
    .where(and(eq(storyBucketItems.userId, userId), eq(storyBucketItems.id, itemId)))
    .get()) as StoryBucketItemRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Bucket item not found' });
  }

  return mapBucketItem(row);
}

export async function deleteBucketItem(userId: string, itemId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(storyBucketItems)
    .where(and(eq(storyBucketItems.userId, userId), eq(storyBucketItems.id, itemId)))
    .run();
}

// Plans are the renamed bucket-items concept.
export async function listPlans(userId: string): Promise<StoryPlan[]> {
  const items = await listBucketItems(userId);
  return items.map((it) => storyPlanSchema.parse(it));
}

export async function createPlan(userId: string, input: StoryPlanCreateInput): Promise<StoryPlan> {
  const payload = storyPlanCreateSchema.parse(input ?? {});
  const created = await createBucketItem(userId, payload);
  return storyPlanSchema.parse(created);
}

export async function updatePlan(userId: string, planId: string, patch: StoryPlanUpdateInput): Promise<StoryPlan> {
  const payload = storyPlanUpdateSchema.parse(patch ?? {});
  const updated = await updateBucketItem(userId, planId, payload);
  return storyPlanSchema.parse(updated);
}

export async function deletePlan(userId: string, planId: string): Promise<void> {
  await deleteBucketItem(userId, planId);
}
