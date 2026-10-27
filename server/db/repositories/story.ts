import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { executeD1Batch, getDb } from '../client';
import { selectInChunks } from '../utils';
import { buildMediaAllocationStatement } from './media';
import { recordStoredMediaItem, unlinkAndMarkOrphanMedia } from './usage';
import { media, storyBucketItems, storyEventMedia, storyEventMediaDrafts, storyEvents, storyPhaseMedia, storyPhases } from '../schema';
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
import { MAX_DAY_MEDIA_ITEMS, type MediaKind } from '~~/lib/domain/media';
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';
import { projectStoryDate, storyDateValueFromProjection, type StoryDatePrecision } from '~~/lib/domain/storyDates';
import { accountTodayKey, latestTodayKey } from '~~/server/utils/accountToday';
import { assertQuotaAvailable, mapQuotaError, assertContentWriteAccess } from '~~/server/utils/entitlements';

type StoryPhaseRow = InferSelectModel<typeof storyPhases>;
type StoryEventRow = InferSelectModel<typeof storyEvents>;
type StoryBucketItemRow = InferSelectModel<typeof storyBucketItems>;

const nowIso = () => new Date().toISOString();

async function mapStoryPhaseConstraint(error: unknown, userId: string): Promise<never> {
  const parts: string[] = [];
  let curr: any = error;
  while (curr && parts.length < 5) {
    if (curr.message) parts.push(String(curr.message));
    curr = curr.cause;
  }
  const message = parts.join(' ') || String(error);

  if (message.includes('quota_exceeded:story_items')) {
    await mapQuotaError(error, userId, 'story_items');
  }
  if (message.includes('story_phase_overlap')) {
    throw createError({ statusCode: 409, statusMessage: 'More than 3 phases would overlap' });
  }
  if (message.includes('story_phase_dense_boundary')) {
    throw createError({ statusCode: 409, statusMessage: 'Too many exact phase boundaries are close together' });
  }
  throw error;
}

type DeletedMediaPaths = { originalPathname: string; displayPathname: string | null; thumbPathname: string } | null;

export async function clearStoryCategoryReferences(userId: string, categoryIds: string[]) {
  const ids = [...new Set(categoryIds.map(id => id.trim()).filter(Boolean))];
  if (!ids.length) return;
  const db = getDb();
  const phaseWhere = and(eq(storyPhases.userId, userId), inArray(storyPhases.categoryId, ids));
  const eventWhere = and(eq(storyEvents.userId, userId), inArray(storyEvents.categoryId, ids));

  await db.update(storyPhases).set({ categoryId: null, colorKey: 'neutral', revision: sql`${storyPhases.revision} + 1`, updatedAt: nowIso() }).where(phaseWhere).run();
  await db.update(storyEvents).set({ categoryId: null, colorKey: 'neutral', revision: sql`${storyEvents.revision} + 1`, updatedAt: nowIso() }).where(eventWhere).run();
}

type AttachStoryEventMediaInput = {
  mediaId: string;
  mediaKind: MediaKind;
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
    endDate: row.endDate ?? null,
    endDatePrecision: row.endDate ? (row.endDatePrecision ?? 'day') : null,
    categoryId: row.categoryId ?? null,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    detailPromptDismissed: Boolean(row.detailPromptDismissed),
    media: mediaItems,
    sortOrder: row.sortOrder ?? 0,
    revision: row.revision ?? 1,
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
    categoryId: row.categoryId ?? null,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    detailPromptDismissed: Boolean(row.detailPromptDismissed),
    media: mediaItems,
    revision: row.revision ?? 1,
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
    originalUrl: `/api/media/${row.id}/display`,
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

/** Whether the account has any saved Story memory or phase (examples are never stored). */
export async function hasStoryItems(userId: string): Promise<boolean> {
  const db = getDb();
  const [event, phase] = await Promise.all([
    db.select({ id: storyEvents.id }).from(storyEvents).where(eq(storyEvents.userId, userId)).limit(1).get(),
    db.select({ id: storyPhases.id }).from(storyPhases).where(eq(storyPhases.userId, userId)).limit(1).get()
  ]);
  return Boolean(event || phase);
}

export async function getStoryMediaTargetTitle(userId: string, kind: 'memory' | 'phase', id: string) {
  const table = kind === 'phase' ? storyPhases : storyEvents;
  const row = await getDb().select({ title: table.title }).from(table)
    .where(and(eq(table.userId, userId), eq(table.id, id))).get();
  return row?.title ?? null;
}

export async function listPhases(
  userId: string,
  options: { sourceMonthDays?: readonly string[]; limit?: number } = {}
): Promise<StoryPhase[]> {
  const db = getDb();
  const sourceDateFilter = options.sourceMonthDays?.length
    ? sql`substr(${storyPhases.startDate}, 6, 5) IN (${sql.join(options.sourceMonthDays.map(value => sql`${value}`), sql`,`)})`
    : undefined;
  const rows = (await db
    .select()
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), sourceDateFilter))
    .orderBy(asc(storyPhases.sortOrder), asc(storyPhases.startDate), asc(storyPhases.title))
    .limit(options.limit ?? -1)
    .all()) as StoryPhaseRow[];

  if (!rows.length) return [];

  const loadMedia = (ids: string[] | null) => db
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
    .where(ids
      ? and(eq(storyPhaseMedia.userId, userId), inArray(storyPhaseMedia.phaseId, ids))
      : eq(storyPhaseMedia.userId, userId))
    .orderBy(asc(storyPhaseMedia.phaseId), asc(storyPhaseMedia.sortOrder), asc(storyPhaseMedia.createdAt))
    .limit(options.limit ? options.limit * 4 : -1)
    .all() as Promise<Array<{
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
  }>>;
  const mediaRows = options.sourceMonthDays
    ? await selectInChunks(rows.map(row => row.id), loadMedia)
    : await loadMedia(null);

  const mediaByPhaseId = new Map<string, StoryEventMediaItem[]>();
  for (const row of mediaRows) {
    const list = mediaByPhaseId.get(row.phaseId) ?? [];
    if (!options.limit || list.length < 4) list.push(mapEventMediaRow(row));
    mediaByPhaseId.set(row.phaseId, list);
  }

  return rows.map((row) => mapPhase(row, mediaByPhaseId.get(row.id) ?? []));
}

function phaseMatchesCreate(row: StoryPhaseRow, payload: StoryPhaseCreateInput) {
  return row.title === payload.title
    && row.startDate === payload.startDate
    && (row.endDate ?? null) === (payload.endDate ?? null)
    && (row.categoryId ?? null) === (payload.categoryId ?? null)
    && row.colorKey === (payload.colorKey ?? 'violet')
    && (row.description ?? null) === (payload.description ?? null)
    && (payload.sortOrder === undefined || row.sortOrder === payload.sortOrder)
}

export async function createPhase(userId: string, input: StoryPhaseCreateInput): Promise<StoryPhase> {
  await assertContentWriteAccess(userId);
  const today = await accountTodayKey(userId);
  const payload = storyPhaseCreateSchema.parse(input ?? {});
  const title = payload.title;
  const startDatePrecision = payload.startDatePrecision ?? 'day';
  const startDate = projectStoryDate({ value: storyDateValueFromProjection(payload.startDate, startDatePrecision), precision: startDatePrecision }, 'start');
  const endDatePrecision = payload.endDate ? (payload.endDatePrecision ?? 'day') : null;
  const endDate = payload.endDate && endDatePrecision
    ? projectStoryDate({ value: storyDateValueFromProjection(payload.endDate, endDatePrecision), precision: endDatePrecision }, 'end', today)
    : null;
  if (startDate > latestTodayKey()) throw createError({ statusCode: 400, statusMessage: 'A Story phase cannot start in the future' });
  if (endDate && endDate < startDate) throw createError({ statusCode: 400, statusMessage: 'Phase end date cannot be before start date' });

  const db = getDb();
  if (payload.id) {
    const existing = await db.select().from(storyPhases)
      .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, payload.id))).get() as StoryPhaseRow | undefined;
    if (existing) {
      if (!phaseMatchesCreate(existing, payload)) throw createError({ statusCode: 409, statusMessage: 'This phase draft was already used.' });
      return mapPhase(existing, await listMediaForPhase(userId, existing.id));
    }
  }

  const existingPhases = await listPhases(userId);
  const phaseRules = evaluateStoryPhaseRules({
    phases: existingPhases,
    draft: {
      startDate,
      startDatePrecision,
      endDate,
      endDatePrecision
    },
    todayDate: today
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
  const id = payload.id ?? crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    startDate,
    startDatePrecision,
    endDate,
    endDatePrecision,
    categoryId: payload.categoryId ?? null,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    sortOrder,
    revision: 1,
    createdAt,
    updatedAt
  } satisfies typeof storyPhases.$inferInsert;

  await assertQuotaAvailable(userId, 'story_items', 1);
  try {
    await db.insert(storyPhases).values(insert).onConflictDoNothing({ target: [storyPhases.userId, storyPhases.id] }).run();
  } catch (error) {
    await mapStoryPhaseConstraint(error, userId);
  }

  const stored = await db.select().from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, id))).get() as StoryPhaseRow | undefined;
  if (!stored) throw createError({ statusCode: 500, statusMessage: 'Could not save phase' });
  if (payload.id && !phaseMatchesCreate(stored, payload)) {
    throw createError({ statusCode: 409, statusMessage: 'This phase draft was already used.' });
  }

  return mapPhase(stored, await listMediaForPhase(userId, id));
}

export async function updatePhase(
  userId: string,
  phaseId: string,
  patch: StoryPhaseUpdateInput
): Promise<{ value: StoryPhase; meaningfulChanged: boolean }> {
  await assertContentWriteAccess(userId);
  const today = await accountTodayKey(userId);
  const payload = storyPhaseUpdateSchema.parse(patch ?? {});
  const { expectedRevision: _expectedRevision, ...changes } = payload;
  if (Object.keys(changes).length === 0) {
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

  const hasStartDatePatch = payload.startDate !== undefined || payload.startDatePrecision !== undefined;
  const hasEndDatePatch = payload.endDate !== undefined || payload.endDatePrecision !== undefined;
  const startDateChanged = payload.startDate !== undefined && payload.startDate !== existingRow.startDate;
  const nextStartPrecision = (payload.startDatePrecision ?? (startDateChanged ? 'day' : existingRow.startDatePrecision)) as StoryDatePrecision;
  const nextStartDate = payload.startDate !== undefined || payload.startDatePrecision !== undefined
    ? projectStoryDate({
        value: storyDateValueFromProjection(payload.startDate ?? existingRow.startDate, nextStartPrecision),
        precision: nextStartPrecision
      }, 'start')
    : existingRow.startDate;
  const rawEndDate = payload.endDate === undefined ? existingRow.endDate : payload.endDate;
  const endDateChanged = payload.endDate !== undefined && payload.endDate !== existingRow.endDate;
  const nextEndPrecision = rawEndDate ? ((payload.endDatePrecision ?? (endDateChanged ? 'day' : existingRow.endDatePrecision) ?? 'day') as StoryDatePrecision) : null;
  const nextEndDate = rawEndDate && nextEndPrecision
    ? projectStoryDate({
        value: storyDateValueFromProjection(rawEndDate, nextEndPrecision),
        precision: nextEndPrecision
      }, 'end', today)
    : null;
  if (rawEndDate === null && payload.endDatePrecision !== undefined) {
    throw createError({ statusCode: 400, statusMessage: 'Ongoing phases cannot have end date metadata' });
  }
  if (rawEndDate !== null && !nextEndPrecision) {
    throw createError({ statusCode: 400, statusMessage: 'Ended phases require date precision' });
  }
  if (nextStartDate > latestTodayKey()) throw createError({ statusCode: 400, statusMessage: 'A Story phase cannot start in the future' });
  if (nextEndDate && nextEndDate < nextStartDate) throw createError({ statusCode: 400, statusMessage: 'Phase end date cannot be before start date' });
  const meaningfulChanged = (payload.title !== undefined && payload.title !== existingRow.title)
    || (hasStartDatePatch && (
      nextStartDate !== existingRow.startDate
      || nextStartPrecision !== existingRow.startDatePrecision
    ))
    || (hasEndDatePatch && (
      nextEndDate !== existingRow.endDate
      || nextEndPrecision !== existingRow.endDatePrecision
    ))
    || (payload.categoryId !== undefined && payload.categoryId !== existingRow.categoryId)
    || (payload.colorKey !== undefined && payload.colorKey !== existingRow.colorKey)
    || (payload.description !== undefined && (payload.description ?? null) !== existingRow.description);

  if (hasStartDatePatch || hasEndDatePatch) {
    const existingPhases = await listPhases(userId);
    const phaseRules = evaluateStoryPhaseRules({
      phases: existingPhases,
      phaseId,
      draft: {
        startDate: nextStartDate,
        startDatePrecision: nextStartPrecision,
        endDate: nextEndDate,
        endDatePrecision: nextEndPrecision
      },
      todayDate: today
    });
    if (phaseRules.blockingMessage) {
      throw createError({ statusCode: 400, statusMessage: phaseRules.blockingMessage });
    }
  }

  const updatedAt = nowIso();
  const expectedRevision = payload.expectedRevision;
  const updateWhere = expectedRevision == null
    ? and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId))
    : and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId), eq(storyPhases.revision, expectedRevision));

  try {
    await db
      .update(storyPhases)
      .set({
        title: payload.title,
        startDate: hasStartDatePatch ? nextStartDate : undefined,
        startDatePrecision: hasStartDatePatch ? nextStartPrecision : undefined,
        endDate: hasEndDatePatch ? nextEndDate : undefined,
        endDatePrecision: hasEndDatePatch ? nextEndPrecision : undefined,
        categoryId: payload.categoryId === undefined ? undefined : payload.categoryId,
        colorKey: payload.colorKey,
        description: payload.description === undefined ? undefined : (payload.description ?? null),
        detailPromptDismissed: payload.detailPromptDismissed ? 1 : undefined,
        sortOrder: payload.sortOrder,
        revision: sql`${storyPhases.revision} + 1`,
        updatedAt
      })
      .where(updateWhere)
      .run();
  } catch (error) {
    await mapStoryPhaseConstraint(error, userId);
  }

  const row = (await db
    .select()
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .get()) as StoryPhaseRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }
  if (expectedRevision != null && (row.revision !== expectedRevision + 1 || row.updatedAt !== updatedAt)) {
    throw createError({ statusCode: 409, statusMessage: 'This phase changed elsewhere. Reload it and try again.' });
  }
  const mediaItems = await listMediaForPhase(userId, row.id);
  return { value: mapPhase(row, mediaItems), meaningfulChanged };
}

export async function deletePhase(userId: string, phaseId: string): Promise<NonNullable<DeletedMediaPaths>[]> {
  const db = getDb();
  const attached = await db.select({ mediaId: storyPhaseMedia.mediaId }).from(storyPhaseMedia)
    .where(and(eq(storyPhaseMedia.userId, userId), eq(storyPhaseMedia.phaseId, phaseId))).all();
  // The phase delete cascades its links; orphan cleanup commits in the same batch.
  const cleanup = await unlinkAndMarkOrphanMedia(userId, attached.map(row => row.mediaId), [
    db.delete(storyPhases).where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId))).toSQL()
  ]);
  return cleanup.filter((value): value is NonNullable<DeletedMediaPaths> => value !== null);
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
  await assertContentWriteAccess(userId);
  await ensureEventExists(userId, eventId);

  const current = await listMediaForEvent(userId, eventId);
  if (!current.some(item => item.id === input.mediaId) && current.length >= MAX_DAY_MEDIA_ITEMS) {
    throw createError({ statusCode: 400, statusMessage: 'This memory already has the maximum number of media items.' });
  }
  const now = nowIso();
  const sortOrder = await nextSortOrderForEvent(userId, eventId);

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
    buildMediaAllocationStatement(userId, input, now),
    {
      sql: `INSERT OR IGNORE INTO story_event_media (user_id, event_id, media_id, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      params: [userId, eventId, input.mediaId, sortOrder, now]
    }
  ]);

  return await listMediaForEvent(userId, eventId);
}

export async function reorderMediaForEvent(userId: string, eventId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  await assertContentWriteAccess(userId);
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
  await assertContentWriteAccess(userId);
  await ensurePhaseExists(userId, phaseId);

  const current = await listMediaForPhase(userId, phaseId);
  if (!current.some(item => item.id === input.mediaId) && current.length >= MAX_DAY_MEDIA_ITEMS) {
    throw createError({ statusCode: 400, statusMessage: 'This phase already has the maximum number of media items.' });
  }
  const now = nowIso();
  const sortOrder = await nextSortOrderForPhase(userId, phaseId);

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
    buildMediaAllocationStatement(userId, input, now),
    {
      sql: `INSERT OR IGNORE INTO story_phase_media (user_id, phase_id, media_id, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      params: [userId, phaseId, input.mediaId, sortOrder, now]
    }
  ]);

  return await listMediaForPhase(userId, phaseId);
}

export async function reorderMediaForPhase(userId: string, phaseId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  await assertContentWriteAccess(userId);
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
  await assertContentWriteAccess(userId);
  const now = nowIso();
  const sortOrder = await nextSortOrderForDraft(userId, draftId);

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
    buildMediaAllocationStatement(userId, input, now),
    {
      sql: `INSERT OR IGNORE INTO story_event_media_drafts (user_id, draft_id, media_id, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      params: [userId, draftId, input.mediaId, sortOrder, now]
    }
  ]);

  return await listMediaForEventDraft(userId, draftId);
}

export async function reorderMediaForEventDraft(userId: string, draftId: string, mediaIds: string[]): Promise<StoryEventMediaItem[]> {
  await assertContentWriteAccess(userId);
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
  await assertContentWriteAccess(userId);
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
  await assertContentWriteAccess(userId);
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
  const [deleted = null] = await unlinkAndMarkOrphanMedia(userId, [mediaId], [
    db.delete(storyEventMediaDrafts)
      .where(and(
        eq(storyEventMediaDrafts.userId, userId),
        eq(storyEventMediaDrafts.draftId, draftId),
        eq(storyEventMediaDrafts.mediaId, mediaId)
      ))
      .toSQL()
  ]);
  const items = await listMediaForEventDraft(userId, draftId);
  return { items, deleted };
}

/** A new-memory draft lives for one compose session (its phone-upload token lasts 15
 * minutes). Drafts untouched for a day are abandoned: their links are dropped and media
 * nothing else references is scheduled for deletion. The delete re-checks the age in SQL,
 * so a draft that received media since the scan is kept. */
export async function expireAbandonedEventMediaDrafts(limit = 20) {
  const db = getDb();
  const cutoff = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const drafts = await db.select({ userId: storyEventMediaDrafts.userId, draftId: storyEventMediaDrafts.draftId })
    .from(storyEventMediaDrafts)
    .groupBy(storyEventMediaDrafts.userId, storyEventMediaDrafts.draftId)
    .having(sql`max(${storyEventMediaDrafts.createdAt}) < ${cutoff}`)
    .limit(Math.max(1, Math.min(100, limit)))
    .all();
  for (const { userId, draftId } of drafts) {
    const rows = await db.select({ mediaId: storyEventMediaDrafts.mediaId }).from(storyEventMediaDrafts)
      .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId))).all();
    await unlinkAndMarkOrphanMedia(userId, rows.map(row => row.mediaId), [{
      sql: `DELETE FROM story_event_media_drafts WHERE user_id=? AND draft_id=?
        AND NOT EXISTS (SELECT 1 FROM story_event_media_drafts recent
          WHERE recent.user_id=? AND recent.draft_id=? AND recent.created_at>=?)`,
      params: [userId, draftId, userId, draftId, cutoff]
    }]);
  }
  return { expired: drafts.length };
}

export async function discardEventMediaDraft(userId: string, draftId: string): Promise<DeletedMediaPaths[]> {
  const db = getDb();
  const rows = await db
    .select({ mediaId: storyEventMediaDrafts.mediaId })
    .from(storyEventMediaDrafts)
    .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
    .all() as Array<{ mediaId: string }>;

  return await unlinkAndMarkOrphanMedia(userId, rows.map(row => row.mediaId), [
    db.delete(storyEventMediaDrafts)
      .where(and(eq(storyEventMediaDrafts.userId, userId), eq(storyEventMediaDrafts.draftId, draftId)))
      .toSQL()
  ]);
}

export async function detachMediaFromEvent(
  userId: string,
  eventId: string,
  mediaId: string
): Promise<{ items: StoryEventMediaItem[]; deleted: DeletedMediaPaths }> {
  await ensureEventExists(userId, eventId);
  const db = getDb();

  const [deleted = null] = await unlinkAndMarkOrphanMedia(userId, [mediaId], [
    db.delete(storyEventMedia)
      .where(and(
        eq(storyEventMedia.userId, userId),
        eq(storyEventMedia.eventId, eventId),
        eq(storyEventMedia.mediaId, mediaId)
      ))
      .toSQL()
  ]);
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

  const [deleted = null] = await unlinkAndMarkOrphanMedia(userId, [mediaId], [
    db.delete(storyPhaseMedia)
      .where(and(
        eq(storyPhaseMedia.userId, userId),
        eq(storyPhaseMedia.phaseId, phaseId),
        eq(storyPhaseMedia.mediaId, mediaId)
      ))
      .toSQL()
  ]);
  const items = await listMediaForPhase(userId, phaseId);
  return { items, deleted };
}

export async function listEvents(
  userId: string,
  options: { sourceMonthDays?: readonly string[]; limit?: number } = {}
): Promise<StoryEvent[]> {
  const db = getDb();
  const sourceDateFilter = options.sourceMonthDays?.length
    ? sql`substr(${storyEvents.eventDate}, 6, 5) IN (${sql.join(options.sourceMonthDays.map(value => sql`${value}`), sql`,`)})`
    : undefined;
  const rows = (await db
    .select()
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), sourceDateFilter))
    .orderBy(asc(storyEvents.eventDate), asc(storyEvents.title))
    .limit(options.limit ?? -1)
    .all()) as StoryEventRow[];

  if (!rows.length) return [];

  const loadMedia = (ids: string[] | null) => db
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
    .where(ids
      ? and(eq(storyEventMedia.userId, userId), inArray(storyEventMedia.eventId, ids))
      : eq(storyEventMedia.userId, userId))
    .orderBy(asc(storyEventMedia.eventId), asc(storyEventMedia.sortOrder), asc(storyEventMedia.createdAt))
    .limit(options.limit ? options.limit * 4 : -1)
    .all() as Promise<Array<{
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
  }>>;
  const mediaRows = options.sourceMonthDays
    ? await selectInChunks(rows.map(row => row.id), loadMedia)
    : await loadMedia(null);

  const mediaByEventId = new Map<string, StoryEventMediaItem[]>();
  for (const row of mediaRows) {
    const list = mediaByEventId.get(row.eventId) ?? [];
    if (!options.limit || list.length < 4) list.push(mapEventMediaRow(row));
    mediaByEventId.set(row.eventId, list);
  }

  return rows.map((row) => mapEvent(row, mediaByEventId.get(row.id) ?? []));
}

function eventMatchesCreate(row: StoryEventRow, payload: StoryEventCreateInput) {
  return row.title === payload.title
    && row.eventDate === payload.eventDate
    && (row.categoryId ?? null) === (payload.categoryId ?? null)
    && row.colorKey === (payload.colorKey ?? 'violet')
    && (row.description ?? null) === (payload.description ?? null)
}

export async function createEvent(userId: string, input: StoryEventCreateInput): Promise<StoryEvent> {
  await assertContentWriteAccess(userId);
  const payload = storyEventCreateSchema.parse(input ?? {});
  const title = payload.title;
  const eventDatePrecision = payload.eventDatePrecision ?? 'day';
  const eventDate = projectStoryDate({ value: storyDateValueFromProjection(payload.eventDate, eventDatePrecision), precision: eventDatePrecision }, 'event');
  if (eventDate > latestTodayKey()) throw createError({ statusCode: 400, statusMessage: 'A Story memory cannot be in the future' });
  const db = getDb();

  if (payload.id) {
    const existing = await db.select().from(storyEvents)
      .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, payload.id))).get() as StoryEventRow | undefined;
    if (existing) {
      if (!eventMatchesCreate(existing, { ...payload, eventDate })) throw createError({ statusCode: 409, statusMessage: 'This memory draft was already used.' });
      return mapEvent(existing, await listMediaForEvent(userId, existing.id));
    }
  }

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = payload.id ?? crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    eventDate,
    eventDatePrecision,
    category: 'none',
    categoryId: payload.categoryId ?? null,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    revision: 1,
    createdAt,
    updatedAt
  } satisfies typeof storyEvents.$inferInsert;

  await assertQuotaAvailable(userId, 'story_items', 1);
  try {
    await db.insert(storyEvents).values(insert).onConflictDoNothing({ target: [storyEvents.userId, storyEvents.id] }).run();
  } catch (error) {
    await mapStoryPhaseConstraint(error, userId);
  }

  const stored = await db.select().from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, id))).get() as StoryEventRow | undefined;
  if (!stored) throw createError({ statusCode: 500, statusMessage: 'Could not save memory' });
  if (payload.id && !eventMatchesCreate(stored, { ...payload, eventDate })) {
    throw createError({ statusCode: 409, statusMessage: 'This memory draft was already used.' });
  }

  return mapEvent(stored, await listMediaForEvent(userId, id));
}

export async function updateEvent(
  userId: string,
  eventId: string,
  patch: StoryEventUpdateInput
): Promise<{ value: StoryEvent; meaningfulChanged: boolean }> {
  const payload = storyEventUpdateSchema.parse(patch ?? {});
  const { expectedRevision: _expectedRevision, ...changes } = payload;
  if (Object.keys(changes).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }
  // Dismissing the detail prompt is a display preference, not content (T0051 archive).
  if (Object.keys(changes).some((key) => key !== 'detailPromptDismissed')) await assertContentWriteAccess(userId);

  const db = getDb();
  const updatedAt = nowIso();
  const expectedRevision = payload.expectedRevision;
  const updateWhere = expectedRevision == null
    ? and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId))
    : and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId), eq(storyEvents.revision, expectedRevision));
  const existing = await db
    .select()
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .get() as StoryEventRow | undefined;
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }
  const hasDatePatch = payload.eventDate !== undefined || payload.eventDatePrecision !== undefined;
  const eventDateChanged = payload.eventDate !== undefined && payload.eventDate !== existing.eventDate;
  const nextPrecision = (payload.eventDatePrecision ?? (eventDateChanged ? 'day' : existing.eventDatePrecision)) as StoryDatePrecision;
  const nextEventDate = hasDatePatch
    ? projectStoryDate({
        value: storyDateValueFromProjection(payload.eventDate ?? existing.eventDate, nextPrecision),
        precision: nextPrecision
      }, 'event')
    : existing.eventDate;
  if (nextEventDate > latestTodayKey()) throw createError({ statusCode: 400, statusMessage: 'A Story memory cannot be in the future' });
  const meaningfulChanged = (payload.title !== undefined && payload.title !== existing.title)
    || (hasDatePatch && (
      nextEventDate !== existing.eventDate
      || nextPrecision !== existing.eventDatePrecision
    ))
    || (payload.categoryId !== undefined && payload.categoryId !== existing.categoryId)
    || (payload.colorKey !== undefined && payload.colorKey !== existing.colorKey)
    || (payload.description !== undefined && (payload.description ?? null) !== existing.description);

  await db
    .update(storyEvents)
    .set({
      title: payload.title,
      eventDate: hasDatePatch ? nextEventDate : undefined,
      eventDatePrecision: hasDatePatch ? nextPrecision : undefined,
      categoryId: payload.categoryId === undefined ? undefined : payload.categoryId,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      detailPromptDismissed: payload.detailPromptDismissed ? 1 : undefined,
      revision: sql`${storyEvents.revision} + 1`,
      updatedAt
    })
    .where(updateWhere)
    .run();

  const row = (await db
    .select()
    .from(storyEvents)
    .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId)))
    .get()) as StoryEventRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }
  if (expectedRevision != null && (row.revision !== expectedRevision + 1 || row.updatedAt !== updatedAt)) {
    throw createError({ statusCode: 409, statusMessage: 'This memory changed elsewhere. Reload it and try again.' });
  }

  const mediaItems = await listMediaForEvent(userId, row.id);
  return { value: mapEvent(row, mediaItems), meaningfulChanged };
}

export async function deleteEvent(userId: string, eventId: string): Promise<NonNullable<DeletedMediaPaths>[]> {
  const db = getDb();
  const attached = await db.select({ mediaId: storyEventMedia.mediaId }).from(storyEventMedia)
    .where(and(eq(storyEventMedia.userId, userId), eq(storyEventMedia.eventId, eventId))).all();
  // The event delete cascades its links; orphan cleanup commits in the same batch.
  const cleanup = await unlinkAndMarkOrphanMedia(userId, attached.map(row => row.mediaId), [
    db.delete(storyEvents).where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, eventId))).toSQL()
  ]);
  return cleanup.filter((value): value is NonNullable<DeletedMediaPaths> => value !== null);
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
  await assertContentWriteAccess(userId);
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
  await assertContentWriteAccess(userId);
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
