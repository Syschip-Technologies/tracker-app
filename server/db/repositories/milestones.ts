import { and, asc, eq, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import { milestoneBucketItems, milestoneEvents, milestonePhases } from '../schema';
import {
  milestoneBucketItemCreateSchema,
  milestoneBucketItemSchema,
  milestoneBucketItemUpdateSchema,
  milestonePlanCreateSchema,
  milestonePlanSchema,
  milestonePlanUpdateSchema,
  milestoneEventCreateSchema,
  normalizeMilestoneEventCategory,
  milestoneEventSchema,
  milestoneEventUpdateSchema,
  milestonePhaseCreateSchema,
  milestonePhaseSchema,
  milestonePhaseUpdateSchema,
  type MilestoneBucketItem,
  type MilestoneBucketItemCreateInput,
  type MilestoneBucketItemUpdateInput,
  type MilestoneEvent,
  type MilestoneEventCreateInput,
  type MilestoneEventUpdateInput,
  type MilestonePhase,
  type MilestonePhaseCreateInput,
  type MilestonePhaseUpdateInput,
  type MilestonePlan,
  type MilestonePlanCreateInput,
  type MilestonePlanUpdateInput
} from '~~/lib/domain/milestones';

type MilestonePhaseRow = InferSelectModel<typeof milestonePhases>;
type MilestoneEventRow = InferSelectModel<typeof milestoneEvents>;
type MilestoneBucketItemRow = InferSelectModel<typeof milestoneBucketItems>;

const nowIso = () => new Date().toISOString();

function mapPhase(row: MilestonePhaseRow): MilestonePhase {
  return milestonePhaseSchema.parse({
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

function mapEvent(row: MilestoneEventRow): MilestoneEvent {
  return milestoneEventSchema.parse({
    id: row.id,
    title: row.title,
    eventDate: row.eventDate,
    category: normalizeMilestoneEventCategory(row.category),
    colorKey: row.colorKey ?? 'violet',
    description: row.description ?? null,
    phaseId: row.phaseId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function mapBucketItem(row: MilestoneBucketItemRow): MilestoneBucketItem {
  return milestoneBucketItemSchema.parse({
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

export async function listPhases(userId: string): Promise<MilestonePhase[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(milestonePhases)
    .where(eq(milestonePhases.userId, userId))
    .orderBy(asc(milestonePhases.sortOrder), asc(milestonePhases.startDate), asc(milestonePhases.title))
    .all()) as MilestonePhaseRow[];

  return rows.map(mapPhase);
}

export async function createPhase(userId: string, input: MilestonePhaseCreateInput): Promise<MilestonePhase> {
  const payload = milestonePhaseCreateSchema.parse(input ?? {});
  const title = payload.title;
  const startDate = payload.startDate;

  const db = getDb();

  let sortOrder = typeof payload.sortOrder === 'number' ? payload.sortOrder : null;
  if (sortOrder === null) {
    const row = (await db
      .select({ max: sql<number>`max(${milestonePhases.sortOrder})` })
      .from(milestonePhases)
      .where(eq(milestonePhases.userId, userId))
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
  } satisfies typeof milestonePhases.$inferInsert;

  await db.insert(milestonePhases).values(insert).run();

  return mapPhase(insert as unknown as MilestonePhaseRow);
}

export async function updatePhase(userId: string, phaseId: string, patch: MilestonePhaseUpdateInput): Promise<MilestonePhase> {
  const payload = milestonePhaseUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(milestonePhases)
    .set({
      title: payload.title,
      startDate: payload.startDate,
      endDate: payload.endDate === undefined ? undefined : (payload.endDate ?? null),
      colorKey: payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      sortOrder: payload.sortOrder,
      updatedAt
    })
    .where(and(eq(milestonePhases.userId, userId), eq(milestonePhases.id, phaseId)))
    .run();

  const row = (await db
    .select()
    .from(milestonePhases)
    .where(and(eq(milestonePhases.userId, userId), eq(milestonePhases.id, phaseId)))
    .get()) as MilestonePhaseRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Phase not found' });
  }

  return mapPhase(row);
}

export async function deletePhase(userId: string, phaseId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(milestonePhases)
    .where(and(eq(milestonePhases.userId, userId), eq(milestonePhases.id, phaseId)))
    .run();
}

export async function listEvents(userId: string): Promise<MilestoneEvent[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(milestoneEvents)
    .where(eq(milestoneEvents.userId, userId))
    .orderBy(asc(milestoneEvents.eventDate), asc(milestoneEvents.title))
    .all()) as MilestoneEventRow[];

  return rows.map(mapEvent);
}

export async function createEvent(userId: string, input: MilestoneEventCreateInput): Promise<MilestoneEvent> {
  const payload = milestoneEventCreateSchema.parse(input ?? {});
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
    category: payload.category ?? 'none',
    colorKey: payload.colorKey ?? 'violet',
    description: payload.description ?? null,
    phaseId: payload.phaseId ?? null,
    createdAt,
    updatedAt
  } satisfies typeof milestoneEvents.$inferInsert;

  const db = getDb();
  await db.insert(milestoneEvents).values(insert).run();

  return mapEvent(insert as unknown as MilestoneEventRow);
}

export async function updateEvent(userId: string, eventId: string, patch: MilestoneEventUpdateInput): Promise<MilestoneEvent> {
  const payload = milestoneEventUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(milestoneEvents)
    .set({
      title: payload.title,
      eventDate: payload.eventDate,
      category: payload.category,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      phaseId: payload.phaseId === undefined ? undefined : (payload.phaseId ?? null),
      updatedAt
    })
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .run();

  const row = (await db
    .select()
    .from(milestoneEvents)
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .get()) as MilestoneEventRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Event not found' });
  }

  return mapEvent(row);
}

export async function deleteEvent(userId: string, eventId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(milestoneEvents)
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .run();
}

export async function ensureBornEvent(userId: string, birthDate: string | null | undefined): Promise<void> {
  if (!birthDate) return;

  const db = getDb();
  const existing = await db
    .select({ id: milestoneEvents.id })
    .from(milestoneEvents)
    .where(eq(milestoneEvents.userId, userId))
    .limit(1)
    .get() as { id: string } | undefined;

  if (existing?.id) return;

  const birthYear = Number.parseInt(String(birthDate).slice(0, 4), 10);
  if (!Number.isFinite(birthYear)) return;

  const createdAt = nowIso();
  await db.insert(milestoneEvents).values({
    id: crypto.randomUUID(),
    userId,
    title: 'Born',
    eventDate: `${birthYear}-01-01`,
    category: 'milestone',
    colorKey: 'amber',
    description: null,
    phaseId: null,
    createdAt,
    updatedAt: createdAt
  }).run();
}

export async function listBucketItems(userId: string): Promise<MilestoneBucketItem[]> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(milestoneBucketItems)
    .where(eq(milestoneBucketItems.userId, userId))
    .orderBy(asc(milestoneBucketItems.targetDate), asc(milestoneBucketItems.title))
    .all()) as MilestoneBucketItemRow[];

  return rows.map(mapBucketItem);
}

export async function createBucketItem(userId: string, input: MilestoneBucketItemCreateInput): Promise<MilestoneBucketItem> {
  const payload = milestoneBucketItemCreateSchema.parse(input ?? {});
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
  } satisfies typeof milestoneBucketItems.$inferInsert;

  const db = getDb();
  await db.insert(milestoneBucketItems).values(insert).run();

  return mapBucketItem(insert as unknown as MilestoneBucketItemRow);
}

export async function updateBucketItem(userId: string, itemId: string, patch: MilestoneBucketItemUpdateInput): Promise<MilestoneBucketItem> {
  const payload = milestoneBucketItemUpdateSchema.parse(patch ?? {});
  if (Object.keys(payload).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(milestoneBucketItems)
    .set({
      title: payload.title,
      targetDate: payload.targetDate === undefined ? undefined : (payload.targetDate ?? null),
      status: payload.status,
      colorKey: payload.colorKey === undefined ? undefined : payload.colorKey,
      description: payload.description === undefined ? undefined : (payload.description ?? null),
      updatedAt
    })
    .where(and(eq(milestoneBucketItems.userId, userId), eq(milestoneBucketItems.id, itemId)))
    .run();

  const row = (await db
    .select()
    .from(milestoneBucketItems)
    .where(and(eq(milestoneBucketItems.userId, userId), eq(milestoneBucketItems.id, itemId)))
    .get()) as MilestoneBucketItemRow | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Bucket item not found' });
  }

  return mapBucketItem(row);
}

export async function deleteBucketItem(userId: string, itemId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(milestoneBucketItems)
    .where(and(eq(milestoneBucketItems.userId, userId), eq(milestoneBucketItems.id, itemId)))
    .run();
}

// Plans are the renamed bucket-items concept.
export async function listPlans(userId: string): Promise<MilestonePlan[]> {
  const items = await listBucketItems(userId);
  return items.map((it) => milestonePlanSchema.parse(it));
}

export async function createPlan(userId: string, input: MilestonePlanCreateInput): Promise<MilestonePlan> {
  const payload = milestonePlanCreateSchema.parse(input ?? {});
  const created = await createBucketItem(userId, payload);
  return milestonePlanSchema.parse(created);
}

export async function updatePlan(userId: string, planId: string, patch: MilestonePlanUpdateInput): Promise<MilestonePlan> {
  const payload = milestonePlanUpdateSchema.parse(patch ?? {});
  const updated = await updateBucketItem(userId, planId, payload);
  return milestonePlanSchema.parse(updated);
}

export async function deletePlan(userId: string, planId: string): Promise<void> {
  await deleteBucketItem(userId, planId);
}
