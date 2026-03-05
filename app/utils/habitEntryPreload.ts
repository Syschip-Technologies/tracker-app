import type { Habit } from '~~/lib/domain/habits';
import { getHabitPeriodBounds } from '~~/lib/domain/habitProgress';
import type { DateKey } from '~~/lib/domain/appData';
import { addMonthsKeyClamped } from '~~/lib/domain/habitChart';

export type HabitEntryRangeRequest = {
  ids: string[];
  from: string;
  to: string;
  key: string;
};

const SHORT_CADENCE_MAX_DAYS = 31;

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

function formatDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
}

function diffDays(fromKey: string, toKey: string): number {
  const from = parseDateKey(fromKey).getTime();
  const to = parseDateKey(toKey).getTime();
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

export function getHabitEntryPreloadWindow(
  habit: Habit,
  todayKey: string,
  weekStartsOn: number = 1
): { from: string; to: string } {
  const periodOpts = { weekStartsOn };
  const currentBounds = getHabitPeriodBounds(habit, todayKey, periodOpts);
  let lookback = currentBounds.start;
  let cursor = addDays(currentBounds.start, -1);
  let completed = 0;

  while (cursor >= habit.startDate && completed < 9) {
    const bounds = getHabitPeriodBounds(habit, cursor, periodOpts);
    if (bounds.start < lookback) lookback = bounds.start;
    cursor = addDays(bounds.start, -1);
    completed += 1;
  }

  const cadenceSpanDays = diffDays(currentBounds.start, currentBounds.end) + 1;
  if (cadenceSpanDays <= SHORT_CADENCE_MAX_DAYS) {
    // Align the habits-page entry preload with the chart modal's 3M preset
    // so opening the chart can be instant without an extra fetch.
    const threeMonthLookback = addMonthsKeyClamped(todayKey as DateKey, -3) as unknown as string;
    if (threeMonthLookback < lookback) lookback = threeMonthLookback;
  }

  return {
    from: lookback < habit.startDate ? habit.startDate : lookback,
    to: todayKey
  };
}

export function buildHabitEntryPreloadRequests(
  habits: Habit[],
  todayKey: string,
  weekStartsOn: number = 1
): HabitEntryRangeRequest[] {
  const grouped = new Map<string, HabitEntryRangeRequest>();

  for (const habit of habits) {
    if (habit.archivedAt) continue;
    const { from, to } = getHabitEntryPreloadWindow(habit, todayKey, weekStartsOn);
    const key = `${from}:${to}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.ids.push(habit.id);
      continue;
    }
    grouped.set(key, { ids: [habit.id], from, to, key });
  }

  return Array.from(grouped.values())
    .map((request) => ({
      ...request,
      ids: request.ids.slice().sort()
    }))
    .sort((left, right) => left.from.localeCompare(right.from));
}
