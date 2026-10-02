import type { Habit } from './habits';

type ArchiveHistory = Pick<Habit, 'archivePeriods' | 'archivedAt'>;

function periodsFor(habit: ArchiveHistory) {
  // Session caches from before archive history was added may omit this field.
  const periods = habit.archivePeriods ?? [];
  if (periods.length || !habit.archivedAt) return periods;
  // Older in-memory/imported records can carry the current marker without a
  // lifecycle list. Deployed records are backfilled by the migration.
  return [{ startedAt: habit.archivedAt, startDate: habit.archivedAt.slice(0, 10), endedAt: null, endDate: null }];
}

export function habitPausedOnDate(habit: ArchiveHistory, date: string) {
  return periodsFor(habit).some((period) => date >= period.startDate
    && (period.endDate === null || date < period.endDate));
}

export function habitPeriodCrossesPause(habit: ArchiveHistory, start: string, end: string) {
  return periodsFor(habit).some((period) => (period.endDate === null || period.endDate > period.startDate)
    && period.startDate <= end
    && (period.endDate === null || period.endDate > start));
}

export function latestHabitResumeDate(habit: ArchiveHistory) {
  return periodsFor(habit).reduce<string | null>((latest, period) =>
    period.endDate && (!latest || period.endDate > latest) ? period.endDate : latest, null);
}
