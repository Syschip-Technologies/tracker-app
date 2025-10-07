import { db } from '../client';
import { dayHabits, days, habits } from '../schema';
import { eq } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { appDataUpsertSchema, dayEntrySchema, habitSchema } from '~~/lib/domain/appData';
import type { AppData } from '~~/lib/domain/appData';

const nowIso = () => new Date().toISOString();

function parseAppData(payload: unknown) {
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
    await db.insert(days)
      .values({
        date: day.date,
        text: day.text ?? '',
        diaryEntry: day.diaryEntry ?? null,
        color: day.color,
        createdAt: day.createdAt ?? now,
        updatedAt: day.updatedAt ?? now
      })
      .onConflictDoUpdate({
        target: days.date,
        set: {
          text: day.text ?? '',
          diaryEntry: day.diaryEntry ?? null,
          color: day.color,
          updatedAt: day.updatedAt ?? now
        }
      })
      .run();

    await db.delete(dayHabits)
      .where(eq(dayHabits.dayDate, day.date))
      .run();

    const uniqueHabitIds = Array.from(new Set(day.completedHabits ?? []))
      .filter((habitId) => validHabitIds.has(habitId));

    if (uniqueHabitIds.length > 0) {
      const links = uniqueHabitIds.map((habitId) => ({ dayDate: day.date, habitId }));
      await db.insert(dayHabits)
        .values(links)
        .onConflictDoNothing()
        .run();
    }
  }
}

export async function upsertDayEntry(dateKey: string, patch: Partial<any>) {
  const now = nowIso();

  const existingDayResult = await db.select().from(days).where(eq(days.date, dateKey)).all();
  const existingDay = (existingDayResult as { results?: DayRow[] | null })?.results?.[0];
  const habitLinkResult = await db
    .select({ habitId: dayHabits.habitId })
    .from(dayHabits)
    .where(eq(dayHabits.dayDate, dateKey))
    .all();
  const existingHabitLinks = (habitLinkResult as { results?: Array<{ habitId: string }> | null })?.results ?? [];

  // Resolve final values combining existing entry with patch
  const textValue = (patch.text ?? existingDay?.text ?? '').trim();
  const diaryValue = (patch.diaryEntry ?? existingDay?.diaryEntry ?? '').trim();
  const colorValue = patch.color ?? existingDay?.color ?? 'neutral';

  // Build completed habits list
  let completedHabitsFinal: string[];
  if (Array.isArray(patch.completedHabits)) {
    const habitResult = await db.select({ id: habits.id }).from(habits).all();
    const validHabitIds = new Set((habitResult as { results?: Array<{ id: string }> | null })?.results?.map((habit) => habit.id) ?? []);
    completedHabitsFinal = Array.from(
      new Set(patch.completedHabits.filter((id): id is string => typeof id === 'string' && validHabitIds.has(id)))
    );
  } else {
    completedHabitsFinal = existingHabitLinks.map((link) => link.habitId);
  }

  const hasContent =
    textValue.length > 0 ||
    diaryValue.length > 0 ||
    completedHabitsFinal.length > 0 ||
    colorValue !== 'neutral';

  if (!hasContent) {
    await db.delete(dayHabits).where(eq(dayHabits.dayDate, dateKey)).run();
    await db.delete(days).where(eq(days.date, dateKey)).run();
    return null;
  }

  const createdAtValue = existingDay?.createdAt ?? now;
  const updatedAtValue = patch.updatedAt ?? now;

  await db.insert(days)
    .values({
      date: dateKey,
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

  await db.delete(dayHabits).where(eq(dayHabits.dayDate, dateKey)).run();

  if (completedHabitsFinal.length > 0) {
    const links = completedHabitsFinal.map((habitId) => ({ dayDate: dateKey, habitId }));
    await db.insert(dayHabits).values(links).onConflictDoNothing().run();
  }

  return dayEntrySchema.parse({
    date: dateKey,
    text: textValue,
    diaryEntry: diaryValue || null,
    color: colorValue,
    completedHabits: completedHabitsFinal,
    createdAt: createdAtValue,
    updatedAt: updatedAtValue
  });
}
