import { and, asc, eq, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import { storyBucketItems, storyEvents, storyPhases } from '../schema';
import {
  storyBucketItemCreateSchema,
  storyBucketItemSchema,
  storyBucketItemUpdateSchema,
  storyPlanCreateSchema,
  storyPlanSchema,
  storyPlanUpdateSchema,
  storyEventCreateSchema,
  storyEventSchema,
  storyEventUpdateSchema,
  storyPhaseCreateSchema,
  storyPhaseSchema,
  storyPhaseUpdateSchema,
  type StoryBucketItem,
  type StoryBucketItemCreateInput,
  type StoryBucketItemUpdateInput,
  type StoryEvent,
  type StoryEventCreateInput,
  type StoryEventUpdateInput,
  type StoryPhase,
  type StoryPhaseCreateInput,
  type StoryPhaseUpdateInput,
  type StoryPlan,
  type StoryPlanCreateInput,
  type StoryPlanUpdateInput
} from '~~/lib/domain/story';

type StoryPhaseRow = InferSelectModel<typeof storyPhases>;
type StoryEventRow = InferSelectModel<typeof storyEvents>;
type StoryBucketItemRow = InferSelectModel<typeof storyBucketItems>;

const nowIso = () => new Date().toISOString();

function mapPhase(row: StoryPhaseRow): StoryPhase {
  return storyPhaseSchema.parse({
    id: row.id,
    title: row.title,
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    sortOrder: row.sortOrder ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function mapEvent(row: StoryEventRow): StoryEvent {
  return storyEventSchema.parse({
    id: row.id,
    title: row.title,
    eventDate: row.eventDate,
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    phaseId: row.phaseId ?? null,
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

export async function listPhases(userId: string): Promise<StoryPhase[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(storyPhases)
    .where(eq(storyPhases.userId, userId))
    .orderBy(asc(storyPhases.sortOrder), asc(storyPhases.startDate), asc(storyPhases.title))
    .all()) as StoryPhaseRow[];

  return rows.map(mapPhase);
}

export async function createPhase(userId: string, input: StoryPhaseCreateInput): Promise<StoryPhase> {
  const payload = storyPhaseCreateSchema.parse(input ?? {});
  const title = payload.title;
  const startDate = payload.startDate;

  const db = getDb();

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
    endDate: payload.endDate ?? null,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    sortOrder,
    createdAt,
    updatedAt
  } satisfies typeof storyPhases.$inferInsert;

  await db.insert(storyPhases).values(insert).run();

  return mapPhase(insert as unknown as StoryPhaseRow);
}

export async function updatePhase(userId: string, phaseId: string, patch: StoryPhaseUpdateInput): Promise<StoryPhase> {
  const payload = storyPhaseUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(storyPhases)
    .set({
      title: payload.title,
      startDate: payload.startDate,
      endDate: payload.endDate === undefined ? undefined : (payload.endDate ?? null),
      colorKey: payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      sortOrder: payload.sortOrder,
      updatedAt
    })
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .run();

  const row = (await db
    .select()
    .from(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .get()) as StoryPhaseRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }

  return mapPhase(row);
}

export async function deletePhase(userId: string, phaseId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(storyPhases)
    .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, phaseId)))
    .run();
}

export async function listEvents(userId: string): Promise<StoryEvent[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(storyEvents)
    .where(eq(storyEvents.userId, userId))
    .orderBy(asc(storyEvents.eventDate), asc(storyEvents.title))
    .all()) as StoryEventRow[];

  return rows.map(mapEvent);
}

export async function createEvent(userId: string, input: StoryEventCreateInput): Promise<StoryEvent> {
  const payload = storyEventCreateSchema.parse(input ?? {});
  const title = payload.title;
  const eventDate = payload.eventDate;

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    eventDate,
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    phaseId: payload.phaseId ?? null,
    createdAt,
    updatedAt
  } satisfies typeof storyEvents.$inferInsert;

  const db = getDb();
  await db.insert(storyEvents).values(insert).run();

  return mapEvent(insert as unknown as StoryEventRow);
}

export async function updateEvent(userId: string, eventId: string, patch: StoryEventUpdateInput): Promise<StoryEvent> {
  const payload = storyEventUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(storyEvents)
    .set({
      title: payload.title,
      eventDate: payload.eventDate,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      phaseId: payload.phaseId === undefined ? undefined : (payload.phaseId ?? null),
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

  return mapEvent(row);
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
