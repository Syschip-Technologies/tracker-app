import { getDb } from '../client';
import { dayHabits, days, habits } from '../schema';
import { and, eq, isNull } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { appDataUpsertSchema, dayEntrySchema, appDataHabitSchema } from '~~/lib/domain/appData';
import type { AppData } from '~~/lib/domain/appData';

const nowIso = () => new Date().toISOString();

function parseAppData(payload: unknown) {
  const parsed = appDataUpsertSchema.parse(payload);
  return parsed;
}

type HabitRow = InferSelectModel<typeof habits>;
type DayRow = InferSelectModel<typeof days>;
type DayHabitRow = InferSelectModel<typeof dayHabits>;

export async function fetchAppData(userId: string): Promise<AppData> {
  try {
    const db = getDb();
    const [dayRows, habitRows, dayHabitRows] = await Promise.all([
      db.select().from(days).where(eq(days.userId, userId)),
      db.select().from(habits).where(eq(habits.userId, userId)),
      db.select().from(dayHabits).where(eq(dayHabits.userId, userId))
    ]) as [DayRow[], HabitRow[], DayHabitRow[]];

    const completedMap = new Map<string, string[]>();
    for (const row of dayHabitRows) {
      if (!completedMap.has(row.dayDate)) {
        completedMap.set(row.dayDate, []);
      }
      completedMap.get(row.dayDate)!.push(row.habitId);
    }

    const dayEntries: AppData['days'] = [];
    for (const row of dayRows) {
      const result = dayEntrySchema.safeParse({
        date: row.date,
        text: row.text,
        journalEntry: row.journalEntry,
        color: row.color,
        completedHabits: completedMap.get(row.date) ?? [],
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      });
      if (result.success) {
        dayEntries.push(result.data);
      } else {
        console.warn('[appData] Skipping invalid day row', row.date, result.error.message);
      }
    }

    const habitEntries: AppData['habits'] = [];
    for (const row of habitRows) {
      const result = appDataHabitSchema.safeParse({
        id: row.id,
        title: row.title,
        startDate: row.startDate,
        completedAt: row.completedAt,
        description: row.description,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      });
      if (result.success) {
        habitEntries.push(result.data);
      } else {
        console.warn('[appData] Skipping invalid habit row', row.id, result.error.message);
      }
    }

    return { version: 1, days: dayEntries, habits: habitEntries };
  }
  catch (error) {
    // If the schema is missing entirely, return empty data so the UI can prompt a reset.
    console.error('[appData] fetchAppData failed, returning empty payload', error);
    return { version: 1, days: [], habits: [] };
  }
}

export async function saveAppData(userId: string, payload: unknown) {
  const parsed = parseAppData(payload);
  const validHabitIds = new Set(parsed.habits.map((habit) => habit.id));
  const now = nowIso();
  const db = getDb();

  if (parsed.days.length === 0) {
    // No journal entries to persist; still upsert habits to keep titles in sync
    for (const habit of parsed.habits) {
      await db.insert(habits)
        .values({
          id: habit.id,
          title: habit.title,
          startDate: habit.startDate,
          completedAt: habit.completedAt ?? null,
          description: habit.description ?? null,
          createdAt: habit.createdAt ?? now,
          updatedAt: habit.updatedAt ?? now,
          userId
        })
        .onConflictDoUpdate({
          target: [habits.userId, habits.id],
          set: {
            title: habit.title,
            startDate: habit.startDate,
            completedAt: habit.completedAt ?? null,
            description: habit.description ?? null,
            updatedAt: habit.updatedAt ?? now
          }
        })
        .run();
    }
    return;
  }

  for (const habit of parsed.habits) {
    await db.insert(habits)
      .values({
        id: habit.id,
        title: habit.title,
        startDate: habit.startDate,
        completedAt: habit.completedAt ?? null,
        description: habit.description ?? null,
        createdAt: habit.createdAt ?? now,
        updatedAt: habit.updatedAt ?? now,
        userId
      })
      .onConflictDoUpdate({
        target: [habits.userId, habits.id],
        set: {
          title: habit.title,
          startDate: habit.startDate,
          completedAt: habit.completedAt ?? null,
          description: habit.description ?? null,
          updatedAt: habit.updatedAt ?? now
        }
      })
      .run();
  }

  for (const day of parsed.days) {
    await db.insert(days)
      .values({
        date: day.date,
        text: day.text ?? '',
        journalEntry: day.journalEntry ?? null,
        color: day.color,
        createdAt: day.createdAt ?? now,
        updatedAt: day.updatedAt ?? now,
        userId
      })
      .onConflictDoUpdate({
        target: [days.userId, days.date],
        set: {
          text: day.text ?? '',
          journalEntry: day.journalEntry ?? null,
          color: day.color,
          updatedAt: day.updatedAt ?? now
        }
      })
      .run();

    await db.delete(dayHabits)
      .where(and(eq(dayHabits.dayDate, day.date), eq(dayHabits.userId, userId)))
      .run();

    const uniqueHabitIds = Array.from(new Set(day.completedHabits ?? []))
      .filter((habitId) => validHabitIds.has(habitId));

    if (uniqueHabitIds.length > 0) {
      const links = uniqueHabitIds.map((habitId) => ({ dayDate: day.date, habitId, userId }));
      await db.insert(dayHabits)
        .values(links)
        .onConflictDoNothing({ target: [dayHabits.userId, dayHabits.dayDate, dayHabits.habitId] })
        .run();
    }
  }
}

export async function upsertDayEntry(userId: string, dateKey: string, patch: Partial<any>) {
  const now = nowIso();
  const db = getDb();

  const existingDayResult = await db.select().from(days).where(and(eq(days.date, dateKey), eq(days.userId, userId))).all();
  const existingDay = (existingDayResult as { results?: DayRow[] | null })?.results?.[0];
  const habitLinkResult = await db
    .select({ habitId: dayHabits.habitId })
    .from(dayHabits)
    .where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId)))
    .all();
  const existingHabitLinks = (habitLinkResult as { results?: Array<{ habitId: string }> | null })?.results ?? [];

  // Resolve final values combining existing entry with patch
  const textValue = (patch.text ?? existingDay?.text ?? '').trim();
  const journalValue = (patch.journalEntry ?? existingDay?.journalEntry ?? '').trim();
  const colorValue = patch.color ?? existingDay?.color ?? 'neutral';

  // Build completed habits list
  let completedHabitsFinal: string[];
  if (Array.isArray(patch.completedHabits)) {
    const habitResult = await db.select({ id: habits.id }).from(habits).where(eq(habits.userId, userId)).all();
    const validHabitIds = new Set((habitResult as { results?: Array<{ id: string }> | null })?.results?.map((habit) => habit.id) ?? []);
    completedHabitsFinal = Array.from(
      new Set(patch.completedHabits.filter((id): id is string => typeof id === 'string' && validHabitIds.has(id)))
    );
  } else {
    completedHabitsFinal = existingHabitLinks.map((link) => link.habitId);
  }

  const hasContent =
    textValue.length > 0 ||
    journalValue.length > 0 ||
    completedHabitsFinal.length > 0 ||
    colorValue !== 'neutral';

  if (!hasContent) {
    await db.delete(dayHabits).where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId))).run();
    await db.delete(days).where(and(eq(days.date, dateKey), eq(days.userId, userId))).run();
    return null;
  }

  const createdAtValue = existingDay?.createdAt ?? now;
  const updatedAtValue = patch.updatedAt ?? now;

  await db.insert(days)
    .values({
      date: dateKey,
      text: textValue,
      journalEntry: journalValue || null,
      color: colorValue,
      createdAt: createdAtValue,
      updatedAt: updatedAtValue,
      userId
    })
    .onConflictDoUpdate({
      target: [days.userId, days.date],
      set: {
        text: textValue,
        journalEntry: journalValue || null,
        color: colorValue,
        updatedAt: updatedAtValue
      }
    })
    .run();

  await db.delete(dayHabits).where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId))).run();

  if (completedHabitsFinal.length > 0) {
    const links = completedHabitsFinal.map((habitId) => ({ dayDate: dateKey, habitId, userId }));
    await db.insert(dayHabits)
      .values(links)
      .onConflictDoNothing({ target: [dayHabits.userId, dayHabits.dayDate, dayHabits.habitId] })
      .run();
  }

  return dayEntrySchema.parse({
    date: dateKey,
    text: textValue,
    journalEntry: journalValue || null,
    color: colorValue,
    completedHabits: completedHabitsFinal,
    createdAt: createdAtValue,
    updatedAt: updatedAtValue
  });
}
