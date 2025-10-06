import { db } from '../client';
import { dayHabits, days, habits } from '../schema';
import { eq } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { appDataUpsertSchema, dayEntrySchema, habitSchema, type DayEntry } from '~~/lib/domain/appData';
import type { AppData } from '~~/lib/domain/appData';

const nowIso = () => new Date().toISOString();

function parseAppData(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid payload: expected object, received ' + typeof payload);
  }
  const parsed = appDataUpsertSchema.parse(payload);
  return parsed;
}

type HabitRow = InferSelectModel<typeof habits>;
type DayRow = InferSelectModel<typeof days>;
type DayHabitRow = InferSelectModel<typeof dayHabits>;

export async function fetchAppData(): Promise<AppData> {
  try {
    const [dayRows, habitRows, dayHabitRows] = await Promise.all([
      db.select().from(days),
      db.select().from(habits),
      db.select().from(dayHabits)
    ]) as [DayRow[], HabitRow[], DayHabitRow[]];

  const completedMap = new Map<string, string[]>();
  for (const row of dayHabitRows) {
    if (!completedMap.has(row.dayDate)) {
      completedMap.set(row.dayDate, []);
    }
    completedMap.get(row.dayDate)!.push(row.habitId);
  }

  const dayEntries = dayRows.map((row) =>
    dayEntrySchema.parse({
      date: row.date,
      text: row.text,
      diaryEntry: row.diaryEntry,
      color: row.color,
      completedHabits: completedMap.get(row.date) ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    })
  );

  const habitEntries = habitRows.map((row) =>
    habitSchema.parse({
      id: row.id,
      title: row.title,
      startDate: row.startDate,
      completedAt: row.completedAt,
      description: row.description,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    })
  );

    return { version: 1, days: dayEntries, habits: habitEntries };
  }
  catch (error) {
    // If the schema is missing entirely, return empty data so the UI can prompt a reset.
    console.error('[appData] fetchAppData failed, returning empty payload', error);
    return { version: 1, days: [], habits: [] };
  }
}

export async function saveAppData(payload: unknown) {
  const parsed = parseAppData(payload);
  const validHabitIds = new Set(parsed.habits.map((habit) => habit.id));
  const now = nowIso();

  if (parsed.days.length === 0) {
    // No diary entries to persist; still upsert habits to keep titles in sync
    for (const habit of parsed.habits) {
      await db.insert(habits)
        .values({
          id: habit.id,
          title: habit.title,
          startDate: habit.startDate,
          completedAt: habit.completedAt ?? null,
          description: habit.description ?? null,
          createdAt: habit.createdAt ?? now,
          updatedAt: habit.updatedAt ?? now
        })
        .onConflictDoUpdate({
          target: habits.id,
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
        updatedAt: habit.updatedAt ?? now
      })
      .onConflictDoUpdate({
        target: habits.id,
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
    const textValue = (day.text ?? '').trim();
    const diaryValue = (day.diaryEntry ?? '').trim();
    const uniqueHabitIds = Array.from(new Set(day.completedHabits ?? []))
      .filter((habitId) => validHabitIds.has(habitId));

    const hasContent = textValue.length > 0 || diaryValue.length > 0 || uniqueHabitIds.length > 0;

    if (!hasContent) {
      await db.delete(dayHabits)
        .where(eq(dayHabits.dayDate, day.date))
        .run();

      await db.delete(days)
        .where(eq(days.date, day.date))
        .run();

      continue;
    }

    await db.insert(days)
      .values({
        date: day.date,
        text: textValue,
        diaryEntry: diaryValue || null,
        color: day.color,
        createdAt: day.createdAt ?? now,
        updatedAt: day.updatedAt ?? now
      })
      .onConflictDoUpdate({
        target: days.date,
        set: {
          text: textValue,
          diaryEntry: diaryValue || null,
          color: day.color,
          updatedAt: day.updatedAt ?? now
        }
      })
      .run();

    await db.delete(dayHabits)
      .where(eq(dayHabits.dayDate, day.date))
      .run();

    if (uniqueHabitIds.length > 0) {
      const links = uniqueHabitIds.map((habitId) => ({ dayDate: day.date, habitId }));
      await db.insert(dayHabits)
        .values(links)
        .onConflictDoNothing()
        .run();
    }
  }
}

// Upsert a single day entry with partial fields. Returns the saved DayEntry or null if deleted.
export async function upsertDayEntry(date: string, patch: Partial<DayEntry>): Promise<DayEntry | null> {
  const now = nowIso();

  // Fetch existing day (if any) and all habit ids once
  const [existing, habitRows] = await Promise.all([
    db.select().from(days).where(eq(days.date, date)).get(),
    db.select({ id: habits.id }).from(habits)
  ]);

  const validHabitIds = new Set(habitRows.map((h) => h.id));

  const textValue = (patch.text ?? existing?.text ?? '').trim();
  const diaryValue = (patch.diaryEntry ?? existing?.diaryEntry ?? '').trim();
  const colorValue = patch.color ?? existing?.color ?? 'neutral';

  // Determine habit links treatment
  let hasHabitLinks = false;
  let newHabitLinks: Array<{ dayDate: string; habitId: string }> | undefined;
  if (patch.completedHabits !== undefined) {
    const uniqueHabitIds = Array.from(new Set(patch.completedHabits))
      .filter((habitId) => validHabitIds.has(habitId));
    hasHabitLinks = uniqueHabitIds.length > 0;
    newHabitLinks = uniqueHabitIds.map((habitId) => ({ dayDate: date, habitId }));
  } else {
    // Leave as-is; check if existing has links
    const count = await db.select().from(dayHabits).where(eq(dayHabits.dayDate, date)).all();
    hasHabitLinks = count.length > 0;
  }

  const hasContent = textValue.length > 0 || diaryValue.length > 0 || hasHabitLinks;

  if (!hasContent) {
    // Delete all traces for this day
    await db.delete(dayHabits).where(eq(dayHabits.dayDate, date)).run();
    await db.delete(days).where(eq(days.date, date)).run();
    return null;
  }

  const createdAtValue = existing?.createdAt ?? now;
  const updatedAtValue = now;

  await db.insert(days)
    .values({
      date,
      text: textValue,
      diaryEntry: diaryValue || null,
      color: colorValue,
      createdAt: createdAtValue,
      updatedAt: updatedAtValue
    })
    .onConflictDoUpdate({
      target: days.date,
      set: {
        text: textValue,
        diaryEntry: diaryValue || null,
        color: colorValue,
        updatedAt: updatedAtValue
      }
    })
    .run();

  if (newHabitLinks) {
    // Replace links only if caller provided them
    await db.delete(dayHabits).where(eq(dayHabits.dayDate, date)).run();
    if (newHabitLinks.length > 0) {
      await db.insert(dayHabits).values(newHabitLinks).onConflictDoNothing().run();
    }
  }

  return {
    date,
    text: textValue,
    diaryEntry: diaryValue || null,
    color: colorValue,
    completedHabits: newHabitLinks
      ? newHabitLinks.map((l) => l.habitId)
      : (await db.select({ habitId: dayHabits.habitId }).from(dayHabits).where(eq(dayHabits.dayDate, date))).map(r => r.habitId),
    createdAt: createdAtValue,
    updatedAt: updatedAtValue
  } satisfies DayEntry;
}
