import { and, asc, eq, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import { milestoneEvents, milestonePhases } from '../schema';

type MilestonePhaseRow = InferSelectModel<typeof milestonePhases>;
type MilestoneEventRow = InferSelectModel<typeof milestoneEvents>;

export type MilestonePhase = Omit<MilestonePhaseRow, 'userId'>;
export type MilestoneEvent = Omit<MilestoneEventRow, 'userId'>;

type CreatePhaseInput = {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null;
  colorKey?: string | null;
  description?: string | null;
  sortOrder?: number | null;
};

type UpdatePhasePatch = Partial<CreatePhaseInput>;

type CreateEventInput = {
  title: string;
  eventDate: string; // YYYY-MM-DD
  description?: string | null;
  phaseId?: string | null;
};

type UpdateEventPatch = Partial<CreateEventInput>;

const nowIso = () => new Date().toISOString();

function mapPhase(row: MilestonePhaseRow): MilestonePhase {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { userId: _userId, ...rest } = row;
  return rest;
}

function mapEvent(row: MilestoneEventRow): MilestoneEvent {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { userId: _userId, ...rest } = row;
  return rest;
}

function requireNonEmptyString(value: unknown, field: string) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw createError({ statusCode: 400, statusMessage: `${field} is required` });
  }
  return value.trim();
}

export async function listPhases(userId: string): Promise<MilestonePhase[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(milestonePhases)
    .where(eq(milestonePhases.userId, userId))
    .orderBy(asc(milestonePhases.sortOrder), asc(milestonePhases.startDate), asc(milestonePhases.title))
    .all<MilestonePhaseRow>();

  return rows.map(mapPhase);
}

export async function createPhase(userId: string, input: CreatePhaseInput): Promise<MilestonePhase> {
  const title = requireNonEmptyString(input?.title, 'title');
  const startDate = requireNonEmptyString(input?.startDate, 'startDate');

  const db = getDb();

  let sortOrder = typeof input.sortOrder === 'number' ? input.sortOrder : null;
  if (sortOrder === null) {
    const row = await db
      .select({ max: sql<number>`max(${milestonePhases.sortOrder})` })
      .from(milestonePhases)
      .where(eq(milestonePhases.userId, userId))
      .get<{ max: number | null } | undefined>();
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
    endDate: input.endDate ?? null,
    colorKey: input.colorKey ?? 'violet',
    description: input.description ?? null,
    sortOrder,
    createdAt,
    updatedAt
  } satisfies typeof milestonePhases.$inferInsert;

  await db.insert(milestonePhases).values(insert).run();

  return mapPhase(insert as unknown as MilestonePhaseRow);
}

export async function updatePhase(userId: string, phaseId: string, patch: UpdatePhasePatch): Promise<MilestonePhase> {
  if (!patch || Object.keys(patch).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(milestonePhases)
    .set({
      title: typeof patch.title === 'string' ? patch.title.trim() : undefined,
      startDate: typeof patch.startDate === 'string' ? patch.startDate.trim() : undefined,
      endDate: patch.endDate === undefined ? undefined : (patch.endDate ?? null),
      colorKey: patch.colorKey === undefined ? undefined : (patch.colorKey ?? 'violet'),
      description: patch.description === undefined ? undefined : (patch.description ?? null),
      sortOrder: typeof patch.sortOrder === 'number' ? patch.sortOrder : undefined,
      updatedAt
    })
    .where(and(eq(milestonePhases.userId, userId), eq(milestonePhases.id, phaseId)))
    .run();

  const row = await db
    .select()
    .from(milestonePhases)
    .where(and(eq(milestonePhases.userId, userId), eq(milestonePhases.id, phaseId)))
    .get<MilestonePhaseRow | undefined>();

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
  const rows = await db
    .select()
    .from(milestoneEvents)
    .where(eq(milestoneEvents.userId, userId))
    .orderBy(asc(milestoneEvents.eventDate), asc(milestoneEvents.title))
    .all<MilestoneEventRow>();

  return rows.map(mapEvent);
}

export async function createEvent(userId: string, input: CreateEventInput): Promise<MilestoneEvent> {
  const title = requireNonEmptyString(input?.title, 'title');
  const eventDate = requireNonEmptyString(input?.eventDate, 'eventDate');

  const createdAt = nowIso();
  const updatedAt = createdAt;
  const id = crypto.randomUUID();

  const insert = {
    id,
    userId,
    title,
    eventDate,
    description: input.description ?? null,
    phaseId: input.phaseId ?? null,
    createdAt,
    updatedAt
  } satisfies typeof milestoneEvents.$inferInsert;

  const db = getDb();
  await db.insert(milestoneEvents).values(insert).run();

  return mapEvent(insert as unknown as MilestoneEventRow);
}

export async function updateEvent(userId: string, eventId: string, patch: UpdateEventPatch): Promise<MilestoneEvent> {
  if (!patch || Object.keys(patch).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No fields to update' });
  }

  const db = getDb();
  const updatedAt = nowIso();

  await db
    .update(milestoneEvents)
    .set({
      title: typeof patch.title === 'string' ? patch.title.trim() : undefined,
      eventDate: typeof patch.eventDate === 'string' ? patch.eventDate.trim() : undefined,
      description: patch.description === undefined ? undefined : (patch.description ?? null),
      phaseId: patch.phaseId === undefined ? undefined : (patch.phaseId ?? null),
      updatedAt
    })
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .run();

  const row = await db
    .select()
    .from(milestoneEvents)
    .where(and(eq(milestoneEvents.userId, userId), eq(milestoneEvents.id, eventId)))
    .get<MilestoneEventRow | undefined>();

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
