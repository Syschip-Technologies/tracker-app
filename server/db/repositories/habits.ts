import { and, eq, gte, lte, desc, asc, sql, inArray } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb, executeD1Batch } from '../client';
import { habits, habitConfigVersions, habitEntries } from '../schema';
import { D1_IN_LIST_CHUNK, selectInChunks, unwrapFirstRow } from '../utils';
import { invalidateAppDataCache } from './appData';
import { assertQuotaAvailable, mapQuotaError, assertContentWriteAccess } from '~~/server/utils/entitlements';
import {
  habitCreateSchema,
  habitUpdateSchema,
  habitConfigInputSchema,
  habitEntryInputSchema,
  habitEntryMutationChangesReport,
  habitEntryUpdateSchema,
  habitSchema,
  habitConfigVersionSchema,
  habitEntrySchema,
  habitArchivePeriodSchema,
  type HabitCreateInput,
  type HabitUpdateInput,
  type HabitConfigInput,
  type HabitEntryInput
} from '~~/lib/domain/habits';
import { timePartsSchema } from '~~/lib/domain/habits';
import { accountTodayKey, earliestTodayKey } from '~~/server/utils/accountToday';

type HabitRow = InferSelectModel<typeof habits>;
type HabitConfigRow = InferSelectModel<typeof habitConfigVersions>;
type HabitEntryRow = InferSelectModel<typeof habitEntries>;
type HabitConfigInsert = typeof habitConfigVersions.$inferInsert;
type HabitEntryInsert = typeof habitEntries.$inferInsert;

const nowIso = () => new Date().toISOString();
const normalizeHabitTitle = (value: string) => value.trim().toLocaleLowerCase();

function rethrowHabitEntryError(error: unknown): never {
  let current: any = error;
  for (let depth = 0; depth < 6 && current; depth += 1, current = current.cause) {
    if (String(current.message ?? '').includes('habit_archived')) {
      throw createError({ statusCode: 409, statusMessage: 'This habit is archived or this day was paused' });
    }
  }
  throw error;
}

async function assertHabitTitleAvailable(userId: string, title: string, excludeHabitId?: string) {
  const normalizedTitle = normalizeHabitTitle(title);
  if (!normalizedTitle) return;

  const db = getDb();
  const existing = await db
    .select({ id: habits.id, archivedAt: habits.archivedAt })
    .from(habits)
    .where(and(
      eq(habits.userId, userId),
      excludeHabitId ? sql`${habits.id} <> ${excludeHabitId}` : sql`1 = 1`,
      sql`lower(trim(${habits.title})) = ${normalizedTitle}`
    ))
    .get();

  if (existing?.id) {
    throw createError({
      statusCode: 409,
      statusMessage: 'A habit with this name already exists',
      data: { code: 'habit_title_taken', archived: Boolean(existing.archivedAt) }
    });
  }
}

function serializeParts(parts?: Record<string, unknown> | null) {
  if (!parts) return null;
  return JSON.stringify(parts);
}

function parseParts(raw?: string | null) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const result = timePartsSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function mapConfig(row?: HabitConfigRow | null) {
  if (!row) return null;
  const boolean = row.booleanCount != null && row.booleanInterval != null && row.booleanUnit
    ? {
      count: row.booleanCount,
      oncePerDay: (row.booleanOncePerDay ?? 0) === 1,
      interval: row.booleanInterval,
      unit: row.booleanUnit
    }
    : null;

  const measured = row.measurementCategory
    ? {
      category: row.measurementCategory,
      unit: row.measurementUnit ?? undefined,
      timeFormat: row.measurementTimeFormat ?? undefined,
      goalValue: row.measurementGoalValue ?? undefined,
      goalParts: parseParts(row.measurementGoalParts) ?? undefined,
      goalUnit: row.measurementGoalUnit ?? row.measurementUnit ?? undefined,
      cadenceInterval: row.measurementEveryInterval ?? 1,
      cadenceUnit: row.measurementEveryUnit ?? 'day',
      everyCount: row.measurementEveryCount ?? undefined,
      countLabelSingular: row.measurementCountLabelSingular ?? undefined,
      countLabelPlural: row.measurementCountLabelPlural ?? undefined,
      customCountLabel: (row.customCountLabel ?? 0) === 1
    }
    : null;

  return habitConfigVersionSchema.parse({
    id: row.id,
    habitId: row.habitId,
    effectiveFrom: row.effectiveFrom,
    trackingMode: row.trackingMode === 'completion' ? 'boolean' : row.trackingMode,
    direction: row.direction,
    boolean,
    measured,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function mapHabit(row: HabitRow, configRow?: HabitConfigRow | null, hasEntries = false) {
  return habitSchema.parse({
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    missedEntryMode: row.missedEntryMode ?? 'neutral',
    sortOrder: row.sortOrder ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt ?? null,
    archivePeriods: habitArchivePeriodSchema.array().parse(JSON.parse(row.archivePeriodsJson)),
    hasEntries: !!hasEntries,
    currentConfig: mapConfig(configRow)
  });
}

function mapEntry(row: HabitEntryRow) {
  return habitEntrySchema.parse({
    id: row.id,
    habitId: row.habitId,
    entryDate: row.entryDate,
    valueNumber: row.valueNumber ?? null,
    valueCount: row.valueCount ?? null,
    valueParts: parseParts(row.valueParts),
    note: row.note ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function buildConfigInsert(
  userId: string,
  habitId: string,
  configId: string,
  effectiveFrom: string,
  payload: HabitConfigInput,
  now: string
): HabitConfigInsert {
  const boolean = payload.trackingMode === 'measured' ? null : payload.boolean!;
  const measured = payload.trackingMode === 'measured' ? payload.measured! : null;

  return {
    id: configId,
    userId,
    habitId,
    effectiveFrom,
    trackingMode: payload.trackingMode,
    direction: payload.direction,
    booleanCount: boolean?.count ?? null,
    booleanOncePerDay: boolean?.oncePerDay ? 1 : 0,
    booleanInterval: boolean?.interval ?? null,
    booleanUnit: boolean?.unit ?? null,
    measurementCategory: measured?.category ?? null,
    measurementUnit: measured?.unit ?? null,
    measurementTimeFormat: measured?.timeFormat ?? null,
    measurementGoalValue: measured?.goalValue ?? null,
    measurementGoalUnit: measured?.goalUnit ?? measured?.unit ?? null,
    measurementGoalParts: measured?.goalParts ? serializeParts(measured.goalParts) : null,
    measurementEveryInterval: measured?.cadenceInterval ?? null,
    measurementEveryUnit: measured?.cadenceUnit ?? null,
    measurementEveryCount: measured?.everyCount ?? null,
    measurementCountLabelSingular: measured?.countLabelSingular ?? null,
    measurementCountLabelPlural: measured?.countLabelPlural ?? null,
    customCountLabel: measured?.customCountLabel ? 1 : 0,
    createdAt: now,
    updatedAt: now
  } satisfies HabitConfigInsert;
}

function resolveEffectiveFrom(
  scope: 'history' | 'future',
  requested: string | undefined,
  habitStart: string,
  today: string
) {
  if (scope === 'history') {
    return requested ?? habitStart ?? today;
  }
  // "future" means "do not retroactively change history by default". The client sends its local day, so accept
  // any requested date that is today somewhere (server/utils/accountToday.ts) while still refusing backdating;
  // without a request, start from the account's today.
  if (requested && requested >= earliestTodayKey()) return requested;
  return today;
}

export async function listHabits(userId: string) {
  const db = getDb();
  const rows = await db
    .select({
      habit: habits,
      config: habitConfigVersions,
      hasEntries: sql<number>`exists(select 1 from ${habitEntries} he where he.user_id = ${userId} and he.habit_id = ${habits.id} limit 1)`
    })
    .from(habits)
    .leftJoin(habitConfigVersions, eq(habits.currentConfigId, habitConfigVersions.id))
    .where(eq(habits.userId, userId))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt), asc(habits.id))
    .all();

  return rows.map((row) => mapHabit(row.habit as HabitRow, (row.config ?? null) as HabitConfigRow | null, !!row.hasEntries));
}

export async function getHabit(userId: string, habitId: string) {
  const db = getDb();
  const row = await db
    .select({
      habit: habits,
      config: habitConfigVersions,
      hasEntries: sql<number>`exists(select 1 from ${habitEntries} he where he.user_id = ${userId} and he.habit_id = ${habitId} limit 1)`
    })
    .from(habits)
    .leftJoin(habitConfigVersions, eq(habits.currentConfigId, habitConfigVersions.id))
    .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
    .get();

  if (!row) return null;
  return mapHabit(row.habit as HabitRow, (row.config ?? null) as HabitConfigRow | null, !!row.hasEntries);
}

export async function createHabit(userId: string, payload: HabitCreateInput) {
  await assertContentWriteAccess(userId);
  const parsed = habitCreateSchema.parse(payload);
  // A replayed create (lost response, same client id) returns the habit it made
  // instead of a misleading duplicate-title conflict.
  if (parsed.id) {
    const existing = await getDb().select({ title: habits.title }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.id, parsed.id))).get();
    if (existing?.title === parsed.title) return await getHabit(userId, parsed.id);
    if (existing) throw createError({ statusCode: 409, statusMessage: 'This habit already exists' });
  }
  await assertHabitTitleAvailable(userId, parsed.title);
  const habitId = parsed.id ?? crypto.randomUUID();
  const configId = crypto.randomUUID();
  const now = nowIso();
  const today = await accountTodayKey(userId);
  const startDate = parsed.startDate ?? today;
  const missedEntryMode = parsed.missedEntryMode ?? (parsed.config.direction === 'at-least' ? 'not-done' : 'neutral');
  const db = getDb();

  const nextSortRow = await db
    .select({ max: sql<number | null>`max(${habits.sortOrder})` })
    .from(habits)
    .where(eq(habits.userId, userId))
    .get();
  const nextSortOrder = (nextSortRow?.max ?? -1) + 1;

  const effectiveFrom = resolveEffectiveFrom(parsed.config.applyScope ?? 'future', parsed.config.effectiveFrom, startDate, today);
  const configRow = buildConfigInsert(userId, habitId, configId, effectiveFrom, parsed.config, now);
  await assertQuotaAvailable(userId, 'active_habits', 1);

  try {
    await executeD1Batch([
      {
        sql: `INSERT INTO habits (id, user_id, title, description, start_date, end_date, missed_entry_mode, completed_at, sort_order, created_at, updated_at, current_config_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [habitId, userId, parsed.title, parsed.description ?? null, startDate, parsed.endDate ?? null, missedEntryMode, null, nextSortOrder, now, now, configId]
      },
      {
        sql: `INSERT INTO habit_config_versions (id, user_id, habit_id, effective_from, tracking_mode, direction, boolean_count, boolean_once_per_day, boolean_interval, boolean_unit, measurement_category, measurement_unit, measurement_time_format, measurement_goal_value, measurement_goal_unit, measurement_goal_parts, measurement_every_interval, measurement_every_unit, measurement_every_count, measurement_count_label_singular, measurement_count_label_plural, custom_count_label, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          configRow.id, configRow.userId, configRow.habitId, configRow.effectiveFrom,
          configRow.trackingMode, configRow.direction, configRow.booleanCount,
          configRow.booleanOncePerDay, configRow.booleanInterval, configRow.booleanUnit,
          configRow.measurementCategory, configRow.measurementUnit, configRow.measurementTimeFormat,
          configRow.measurementGoalValue, configRow.measurementGoalUnit, configRow.measurementGoalParts,
          configRow.measurementEveryInterval, configRow.measurementEveryUnit, configRow.measurementEveryCount,
          configRow.measurementCountLabelSingular, configRow.measurementCountLabelPlural, configRow.customCountLabel,
          configRow.createdAt, configRow.updatedAt
        ]
      }
    ]);
  } catch (error) {
    await mapQuotaError(error, userId, 'active_habits');
  }

  invalidateAppDataCache(userId);
  return await getHabit(userId, habitId);
}

export async function reorderHabits(userId: string, orderedIds: string[]) {
  await assertContentWriteAccess(userId);
  const db = getDb();
  const now = nowIso();
  const unique = Array.from(new Set((orderedIds || []).map(String).filter(Boolean)));

  const existingRows = await db
    .select({ id: habits.id })
    .from(habits)
    .where(eq(habits.userId, userId))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt), asc(habits.id))
    .all();
  const existingIds = existingRows.map((r) => r.id);
  const existingSet = new Set(existingIds);

  const requested = unique.filter((id) => existingSet.has(id));
  const requestedSet = new Set(requested);
  const remaining = existingIds.filter((id) => !requestedSet.has(id));
  const finalOrder = [...requested, ...remaining];

  if (finalOrder.length === 0) {
    return [];
  }

  // Cloudflare D1 (via the drizzle D1 driver) does not reliably support the
  // transaction API (it issues BEGIN) and has shown issues with CASE-based bulk
  // updates. Use a simple sequence of updates. Worst-case partial updates are
  // recoverable by retrying the reorder request.
  for (let i = 0; i < finalOrder.length; i++) {
    const id = finalOrder[i];
    if (!id) continue;
    await db
      .update(habits)
      .set({ sortOrder: i, updatedAt: now })
      .where(and(eq(habits.userId, userId), eq(habits.id, id)))
      .run();
  }

  invalidateAppDataCache(userId);
  return finalOrder;
}

export async function updateHabit(userId: string, habitId: string, patch: HabitUpdateInput) {
  const parsed = habitUpdateSchema.parse(patch);
  if (Object.keys(parsed).length === 0) {
    return await getHabit(userId, habitId);
  }
  // Archiving stays available in the T0051 archive; restoring passes the quota check (which guards too).
  if (parsed.archivedAt === undefined) await assertContentWriteAccess(userId);
  if (parsed.archivedAt !== undefined) {
    if (Object.keys(parsed).some((key) => key !== 'archivedAt' && key !== 'lifecycleDate')) {
      throw createError({ statusCode: 400, statusMessage: 'Archive state must be changed separately' });
    }
    const now = nowIso();
    const utcDay = now.slice(0, 10);
    const day = parsed.lifecycleDate ?? utcDay;
    if (Math.abs(Date.parse(`${day}T00:00:00Z`) - Date.parse(`${utcDay}T00:00:00Z`)) > 86400000) {
      throw createError({ statusCode: 400, statusMessage: 'Archive date must be today' });
    }
    const db = getDb();
    const existing = await db.select({ archivedAt: habits.archivedAt }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.id, habitId))).get();
    if (!existing) return null;
    if (parsed.archivedAt === null && existing.archivedAt) await assertQuotaAvailable(userId, 'active_habits', 1);
    try {
      if (parsed.archivedAt !== null) {
        await db.update(habits).set({
          archivedAt: now, updatedAt: now,
          archivePeriodsJson: sql`json_insert(${habits.archivePeriodsJson}, '$[#]', json_object(
            'startedAt', ${now}, 'startDate', ${day}, 'endedAt', NULL, 'endDate', NULL))`
        }).where(and(eq(habits.userId, userId), eq(habits.id, habitId), sql`${habits.archivedAt} IS NULL`)).run();
      } else {
        await db.update(habits).set({
          archivedAt: null, updatedAt: now,
          archivePeriodsJson: sql`CASE WHEN json_array_length(${habits.archivePeriodsJson}) = 0 THEN
            json_array(json_object('startedAt', ${habits.archivedAt}, 'startDate', substr(${habits.archivedAt}, 1, 10),
              'endedAt', ${now}, 'endDate', ${day}))
            ELSE json_set(${habits.archivePeriodsJson},
              '$[' || (json_array_length(${habits.archivePeriodsJson}) - 1) || '].endedAt', ${now},
              '$[' || (json_array_length(${habits.archivePeriodsJson}) - 1) || '].endDate', ${day}) END`
        }).where(and(eq(habits.userId, userId), eq(habits.id, habitId), sql`${habits.archivedAt} IS NOT NULL`)).run();
      }
    } catch (error) {
      await mapQuotaError(error, userId, 'active_habits');
    }
    invalidateAppDataCache(userId);
    return await getHabit(userId, habitId);
  }
  if (parsed.lifecycleDate !== undefined) {
    throw createError({ statusCode: 400, statusMessage: 'Archive date requires archive state' });
  }
  if (parsed.title !== undefined) {
    await assertHabitTitleAvailable(userId, parsed.title, habitId);
  }

  if (parsed.startDate !== undefined) {
    const earliestEntry = await getDb()
      .select({ date: sql<string | null>`min(${habitEntries.entryDate})` })
      .from(habitEntries)
      .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId)))
      .get();
    if (earliestEntry?.date && parsed.startDate > earliestEntry.date) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Start date must be on or before the first existing entry'
      });
    }
  }

  const now = nowIso();
  const updatePayload: Partial<typeof habits.$inferInsert> = { updatedAt: now };
  if (parsed.title !== undefined) updatePayload.title = parsed.title;
  if (parsed.description !== undefined) updatePayload.description = parsed.description;
  if (parsed.startDate !== undefined) updatePayload.startDate = parsed.startDate;
  if (parsed.endDate !== undefined) updatePayload.endDate = parsed.endDate ?? null;
  if (parsed.missedEntryMode !== undefined) updatePayload.missedEntryMode = parsed.missedEntryMode;
  const db = getDb();
  try {
    await db.update(habits)
      .set(updatePayload)
      .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
      .run();
  } catch (error) {
    await mapQuotaError(error, userId, 'active_habits');
  }

  invalidateAppDataCache(userId);
  return await getHabit(userId, habitId);
}

export async function createHabitConfigVersion(userId: string, habitId: string, payload: HabitConfigInput) {
  await assertContentWriteAccess(userId);
  const parsed = habitConfigInputSchema.parse(payload);
  const db = getDb();
  const habitRow = (await db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
    .get()) as HabitRow | undefined;
  if (!habitRow) {
    throw createError({ statusCode: 404, statusMessage: 'Habit not found' });
  }

  // Safety guard: enabling once-per-day changes the meaning of existing
  // numeric counts. Allow it only when historical counts never exceeded 1.
  if (parsed.trackingMode === 'boolean' && parsed.boolean?.oncePerDay) {
    const currentConfigId = (habitRow as any).currentConfigId as string | null | undefined;
    let alreadyOncePerDay = false;
    if (currentConfigId) {
      const currentCfg = await db
        .select({ booleanOncePerDay: habitConfigVersions.booleanOncePerDay })
        .from(habitConfigVersions)
        .where(and(eq(habitConfigVersions.userId, userId), eq(habitConfigVersions.id, currentConfigId)))
        .get();
      const currentCfgRow = currentCfg as { booleanOncePerDay: number | null } | undefined;
      alreadyOncePerDay = (currentCfgRow?.booleanOncePerDay ?? 0) === 1;
    }

    if (!alreadyOncePerDay) {
      const maxRow = await db
        .select({ maxCount: sql<number>`max(coalesce(${habitEntries.valueCount}, 0))` })
        .from(habitEntries)
        .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId)))
        .get();
      const maxRowTyped = maxRow as { maxCount: number | null } | undefined;
      const maxCount = Number(maxRowTyped?.maxCount ?? 0);
      if (maxCount > 1) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Cannot enable once-per-day when existing entries have counts > 1'
        });
      }
    }
  }

  const now = nowIso();
  const configId = crypto.randomUUID();
  const effectiveFrom = resolveEffectiveFrom(parsed.applyScope ?? 'future', parsed.effectiveFrom, habitRow.startDate, await accountTodayKey(userId));

  // When applying a config to the entire history, ensure it truly overrides
  // any previously-created config versions (including those with later
  // effectiveFrom dates). We do this by normalizing all existing config
  // versions for the habit to the same effectiveFrom, so the most recently
  // created config wins via the (effectiveFrom desc, createdAt desc) ordering.
  const configRow = buildConfigInsert(userId, habitId, configId, effectiveFrom, parsed, now);

  // History normalization, the new version and the current pointer commit together.
  await executeD1Batch([
    ...((parsed.applyScope ?? 'future') === 'history'
      ? [db
        .update(habitConfigVersions)
        .set({ effectiveFrom, updatedAt: now })
        .where(and(eq(habitConfigVersions.userId, userId), eq(habitConfigVersions.habitId, habitId)))
        .toSQL()]
      : []),
    db.insert(habitConfigVersions).values(configRow).toSQL(),
    db.update(habits)
      .set({ currentConfigId: configId, updatedAt: now })
      .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
      .toSQL()
  ]);

  return mapConfig({ ...configRow, createdAt: now, updatedAt: now } as HabitConfigRow);
}

export async function listHabitEntriesBulk(
  userId: string,
  habitIds: string[],
  opts: { from?: string; to?: string; limit?: number } = {}
) {
  return (await listHabitEntriesBulkPage(userId, habitIds, opts)).entries;
}

/** Exposes raw-row truncation so eligibility never guesses from incomplete history. */
export async function listHabitEntriesBulkPage(
  userId: string,
  habitIds: string[],
  opts: { from?: string; to?: string; limit?: number } = {}
) {
  if (!habitIds.length) return { entries: [], truncated: false };
  const db = getDb();
  const chunked = habitIds.length > D1_IN_LIST_CHUNK;
  let rows = await selectInChunks(habitIds, chunk => db
    .select()
    .from(habitEntries)
    .where(
      and(
        eq(habitEntries.userId, userId),
        inArray(habitEntries.habitId, chunk),
        opts.from ? gte(habitEntries.entryDate, opts.from) : undefined,
        opts.to ? lte(habitEntries.entryDate, opts.to) : undefined
      )
    )
    // Ensure newest entry wins if duplicates exist for the same day.
    .orderBy(
      asc(habitEntries.habitId),
      desc(habitEntries.entryDate),
      desc(habitEntries.updatedAt),
      desc(habitEntries.createdAt),
      desc(habitEntries.id)
    )
    .limit(opts.limit ?? -1)
    .all() as Promise<HabitEntryRow[]>);
  if (chunked) {
    // Re-apply the SQL order and limit across chunks.
    const cmp = (a: unknown, b: unknown) => (String(a ?? '') < String(b ?? '') ? -1 : String(a ?? '') > String(b ?? '') ? 1 : 0);
    rows.sort((a, b) => cmp(a.habitId, b.habitId) || cmp(b.entryDate, a.entryDate)
      || cmp(b.updatedAt, a.updatedAt) || cmp(b.createdAt, a.createdAt) || cmp(b.id, a.id));
    if (opts.limit != null && opts.limit >= 0) rows = rows.slice(0, opts.limit);
  }

  // Deduplicate by (habitId, entryDate). The app treats a day as having a
  // single aggregated entry; older duplicates can exist due to previous bugs.
  const seen = new Set<string>();
  const deduped: HabitEntryRow[] = [];
  for (const row of rows) {
    const key = `${row.habitId}::${row.entryDate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(row);
  }
  return { entries: deduped.map(mapEntry), truncated: opts.limit != null && opts.limit > 0 && rows.length >= opts.limit };
}

/** One configuration per owned habit, with the same date/tie rules as the domain resolver. */
export async function listHabitsForReminderDate(userId: string, habitIds: string[], date: string) {
  if (!habitIds.length) return [];
  const rows = await getDb().select({ habit: habits, config: habitConfigVersions }).from(habits)
    .leftJoin(habitConfigVersions, sql`${habitConfigVersions.userId}=${userId}
      AND ${habitConfigVersions.habitId}=${habits.id} AND ${habitConfigVersions.id} = COALESCE(
      (SELECT c.id FROM habit_config_versions c
        WHERE c.user_id=${userId} AND c.habit_id=${habits.id} AND c.effective_from<=${date}
        ORDER BY c.effective_from DESC, c.created_at DESC, c.id DESC LIMIT 1),
      (SELECT c.id FROM habit_config_versions c
        WHERE c.user_id=${userId} AND c.habit_id=${habits.id}
        ORDER BY c.effective_from ASC, c.created_at DESC, c.id DESC LIMIT 1),
      ${habits.currentConfigId})`)
    .where(and(eq(habits.userId, userId), inArray(habits.id, habitIds))).all();
  return rows.map(row => mapHabit(row.habit, row.config));
}

export async function listHabitConfigVersions(userId: string, habitId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(habitConfigVersions)
    .where(and(eq(habitConfigVersions.userId, userId), eq(habitConfigVersions.habitId, habitId)))
    .orderBy(desc(habitConfigVersions.effectiveFrom), desc(habitConfigVersions.createdAt))
    .all() as HabitConfigRow[];

  return rows.flatMap((row) => {
    const config = mapConfig(row);
    return config ? [config] : [];
  });
}

export async function listHabitEntries(userId: string, habitId: string, opts?: { from?: string; to?: string }) {
  const conditions = [eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId)];
  if (opts?.from) {
    conditions.push(gte(habitEntries.entryDate, opts.from));
  }
  if (opts?.to) {
    conditions.push(lte(habitEntries.entryDate, opts.to));
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(habitEntries)
    .where(and(...conditions))
    // Ensure newest entry wins if duplicates exist for the same day.
    .orderBy(
      desc(habitEntries.entryDate),
      desc(habitEntries.updatedAt),
      desc(habitEntries.createdAt),
      desc(habitEntries.id)
    )
    .all() as HabitEntryRow[];

  const seenDates = new Set<string>();
  const deduped: HabitEntryRow[] = [];
  for (const row of rows) {
    if (seenDates.has(row.entryDate)) continue;
    seenDates.add(row.entryDate);
    deduped.push(row);
  }
  return deduped.map((row) => mapEntry(row));
}

export async function getHabitChartMeta(userId: string, habitId: string) {
  const db = getDb();

  const minMax = await db
    .select({
      min: sql<string | null>`min(${habitEntries.entryDate})`,
      max: sql<string | null>`max(${habitEntries.entryDate})`
    })
    .from(habitEntries)
    .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId)))
    .get();

  const yearExpr = sql<string>`substr(${habitEntries.entryDate}, 1, 4)`;
  const yearRows = await db
    .select({ year: yearExpr })
    .from(habitEntries)
    .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId)))
    .groupBy(yearExpr)
    .orderBy(desc(yearExpr))
    .all();

  const years = yearRows
    .map((r) => Number((r as any).year))
    .filter((y) => Number.isFinite(y)) as number[];

  return {
    minEntryDate: minMax?.min ?? null,
    maxEntryDate: minMax?.max ?? null,
    years
  };
}

async function getHabitEntry(userId: string, habitId: string, entryId: string) {
  const db = getDb();
  const result = await db
    .select()
    .from(habitEntries)
    .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId), eq(habitEntries.id, entryId)))
    .get();
  const typedRow = unwrapFirstRow<HabitEntryRow>(result);
  if (!typedRow) return null;
  return mapEntry(typedRow);
}

export async function getHabitEntryForDate(userId: string, habitId: string, entryDate: string) {
  const db = getDb();
  const result = await db
    .select()
    .from(habitEntries)
    .where(and(
      eq(habitEntries.userId, userId),
      eq(habitEntries.habitId, habitId),
      eq(habitEntries.entryDate, entryDate)
    ))
    .orderBy(desc(habitEntries.updatedAt), desc(habitEntries.createdAt), desc(habitEntries.id))
    .get();
  const typedRow = unwrapFirstRow<HabitEntryRow>(result);
  return typedRow ? mapEntry(typedRow) : null;
}

export async function upsertHabitEntryForDate(
  userId: string,
  habitId: string,
  entryDate: string,
  payload: HabitEntryInput
) {
  return (await upsertHabitEntryForDateWithOutcome(userId, habitId, entryDate, payload)).value;
}

export async function upsertHabitEntryForDateWithOutcome(
  userId: string,
  habitId: string,
  entryDate: string,
  payload: HabitEntryInput
) {
  await assertContentWriteAccess(userId);
  const parsed = habitEntryInputSchema.parse({ ...payload, entryDate });
  const previous = await getHabitEntryForDate(userId, habitId, entryDate);
  const now = nowIso();
  const insertRow: HabitEntryInsert = {
    id: parsed.id ?? crypto.randomUUID(),
    userId,
    habitId,
    entryDate,
    valueNumber: parsed.valueNumber ?? null,
    valueCount: parsed.valueCount ?? null,
    valueParts: parsed.valueParts ? serializeParts(parsed.valueParts) : null,
    note: parsed.note ?? null,
    createdAt: now,
    updatedAt: now
  };

  const db = getDb();
  try { await db.insert(habitEntries)
    .values(insertRow)
    .onConflictDoUpdate({
      target: [habitEntries.userId, habitEntries.habitId, habitEntries.entryDate],
      set: {
        valueNumber: insertRow.valueNumber,
        valueCount: insertRow.valueCount,
        valueParts: insertRow.valueParts,
        note: insertRow.note,
        updatedAt: now
      }
    })
    .run();
  } catch (error) { rethrowHabitEntryError(error); }

  invalidateAppDataCache(userId);
  return {
    value: await getHabitEntryForDate(userId, habitId, entryDate),
    meaningfulReportChanged: habitEntryMutationChangesReport(previous, parsed)
  };
}

export async function createHabitEntry(userId: string, habitId: string, payload: HabitEntryInput) {
  const parsed = habitEntryInputSchema.parse(payload);
  return await upsertHabitEntryForDate(userId, habitId, parsed.entryDate, parsed);
}

export async function createHabitEntryWithOutcome(userId: string, habitId: string, payload: HabitEntryInput) {
  await assertContentWriteAccess(userId);
  const parsed = habitEntryInputSchema.parse(payload);
  return await upsertHabitEntryForDateWithOutcome(userId, habitId, parsed.entryDate, parsed);
}

export async function updateHabitEntry(
  userId: string,
  habitId: string,
  entryId: string,
  patch: Partial<HabitEntryInput>
) {
  return (await updateHabitEntryWithOutcome(userId, habitId, entryId, patch)).value;
}

export async function updateHabitEntryWithOutcome(
  userId: string,
  habitId: string,
  entryId: string,
  patch: Partial<HabitEntryInput>
) {
  await assertContentWriteAccess(userId);
  const parsed = habitEntryUpdateSchema.parse(patch ?? {});
  const previous = await getHabitEntry(userId, habitId, entryId);
  if (Object.keys(parsed).length === 0) {
    return { value: previous, meaningfulReportChanged: false };
  }
  const now = nowIso();
  const updatePayload: Partial<typeof habitEntries.$inferInsert> = { updatedAt: now };
  if (parsed.entryDate !== undefined) updatePayload.entryDate = parsed.entryDate;
  if (parsed.valueNumber !== undefined) updatePayload.valueNumber = parsed.valueNumber ?? null;
  if (parsed.valueCount !== undefined) updatePayload.valueCount = parsed.valueCount ?? null;
  if (parsed.valueParts !== undefined) updatePayload.valueParts = parsed.valueParts ? serializeParts(parsed.valueParts) : null;
  if (parsed.note !== undefined) updatePayload.note = parsed.note ?? null;
  const db = getDb();
  try { await db.update(habitEntries)
    .set(updatePayload)
    .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId), eq(habitEntries.id, entryId)))
    .run();
  } catch (error) { rethrowHabitEntryError(error); }

  invalidateAppDataCache(userId);
  return {
    value: await getHabitEntry(userId, habitId, entryId),
    meaningfulReportChanged: habitEntryMutationChangesReport(previous, parsed)
  };
}

export async function deleteHabitEntryForDate(userId: string, habitId: string, entryDate: string) {
  const db = getDb();
  await db.delete(habitEntries)
    .where(and(
      eq(habitEntries.userId, userId),
      eq(habitEntries.habitId, habitId),
      eq(habitEntries.entryDate, entryDate)
    ))
    .run();
  invalidateAppDataCache(userId);
}

export async function deleteHabitEntry(userId: string, habitId: string, entryId: string) {
  const db = getDb();
  await db.delete(habitEntries)
    .where(and(eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId), eq(habitEntries.id, entryId)))
    .run();
  invalidateAppDataCache(userId);
}

export async function deleteHabit(userId: string, habitId: string) {
  const now = nowIso();
  // Habit reminder schedules have no foreign key to the habit. They go with it, and
  // their unsent occurrences are suppressed exactly as a schedule delete does.
  await executeD1Batch([
    {
      sql: `UPDATE reminder_delivery_outbox SET status='suppressed', diagnostic_code='schedule_deleted', updated_at=?
        WHERE user_id=? AND status IN ('pending', 'processing') AND submitted_at IS NULL
          AND schedule_id IN (SELECT id FROM reminder_schedules WHERE user_id=? AND habit_id=?)`,
      params: [now, userId, userId, habitId]
    },
    { sql: 'DELETE FROM reminder_schedules WHERE user_id=? AND habit_id=?', params: [userId, habitId] },
    { sql: 'DELETE FROM habits WHERE user_id=? AND id=?', params: [userId, habitId] }
  ]);

  invalidateAppDataCache(userId);
}
