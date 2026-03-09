import type { Habit, HabitEntry } from './habits';
import { getHabitPeriodBounds, getHabitPeriodStatus } from './habitProgress';
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeTone } from './home';

type PeriodOptions = {
  weekStartsOn?: 'monday' | 'sunday';
};

type HabitStatusKey =
  | 'on-track'
  | 'at-risk'
  | 'behind-goal'
  | 'not-logged-today'
  | 'under-cap'
  | 'open-period';

type HabitDecisionState = {
  successDecided: boolean;
  failureDecided: boolean;
};

export type HomeHabitStatusSummary = {
  streak: number;
  bucket: HomeHabitBucket;
  statusKey: HabitStatusKey;
  statusLabel: string;
  statusTone: HomeTone;
  sectionLabel: string;
  sectionTone: HomeTone;
  surfaceTone: HomeTone;
  sortRank: number;
  needsAttention: boolean;
  isBinaryGoal: boolean;
};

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

function hasEntryReport(entry: HabitEntry | undefined | null): boolean {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
}

export function normalizeHabitDirection(direction: unknown): 'at-least' | 'at-most' {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
}

export function isBinaryGoalHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(config?.trackingMode === 'boolean' && config.boolean?.oncePerDay && (config.boolean.count || 1) === 1);
}

export function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;
  return true;
}

function usesMultiDayCadence(habit: Habit): boolean {
  const config = habit.currentConfig;
  if (!config) return false;

  if (config.trackingMode === 'boolean' && config.boolean) {
    return config.boolean.unit !== 'day' || (config.boolean.interval || 1) > 1;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    return config.measured.cadenceUnit !== 'day' || (config.measured.cadenceInterval || 1) > 1;
  }

  return false;
}

function decisionForStatus(habit: Habit, todayKey: string, status: ReturnType<typeof getHabitPeriodStatus>): HabitDecisionState {
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);
  const windowClosed = status.end < todayKey;

  if (status.required == null) {
    return {
      successDecided: false,
      failureDecided: false
    };
  }

  if (direction === 'at-most') {
    const failureDecided = status.actual > status.required;
    const successDecided = !failureDecided
      && windowClosed
      && (habit.missedEntryMode !== 'neutral' || status.hasReports);
    return { successDecided, failureDecided };
  }

  const successDecided = status.actual >= status.required;
  const failureDecided = !successDecided
    && windowClosed
    && (habit.missedEntryMode !== 'neutral' || status.hasReports);

  return { successDecided, failureDecided };
}

function cadencePeriodOutcome(
  habit: Habit,
  entries: HabitEntry[],
  periodEnd: string,
  todayKey: string,
  options: PeriodOptions
): 'success' | 'fail' | 'unresolved' {
  const status = getHabitPeriodStatus(habit, entries, periodEnd, options);
  if (status.required == null) return 'unresolved';
  if (habit.missedEntryMode === 'neutral' && !status.hasReports) return 'unresolved';

  const direction = normalizeHabitDirection(habit.currentConfig?.direction);
  const isStrictPast = status.end < todayKey;

  if (direction === 'at-most') {
    if (status.actual > status.required) return 'fail';
    if (isStrictPast) return 'success';
    return 'unresolved';
  }

  if (status.actual >= status.required) return 'success';
  if (isStrictPast) return 'fail';
  return 'unresolved';
}

function cadenceGoalStreakForHabit(
  habit: Habit,
  entries: HabitEntry[],
  todayKey: string,
  options: PeriodOptions
): number {
  const seen = new Set<string>();
  let cursor = todayKey;
  let streak = 0;
  let skippingUnresolvedTail = true;

  for (let guard = 0; guard < 365; guard += 1) {
    if (cursor < habit.startDate) break;
    const bounds = getHabitPeriodBounds(habit, cursor, options);
    const key = `${bounds.start}:${bounds.end}`;
    if (seen.has(key)) break;
    seen.add(key);

    const outcome = cadencePeriodOutcome(habit, entries, bounds.end, todayKey, options);
    if (skippingUnresolvedTail && outcome === 'unresolved') {
      cursor = addDays(bounds.start, -1);
      continue;
    }
    skippingUnresolvedTail = false;
    if (outcome !== 'success') break;
    streak += 1;
    cursor = addDays(bounds.start, -1);
  }

  return streak;
}

function windowStreakForHabit(
  habit: Habit,
  entries: HabitEntry[],
  todayKey: string,
  byDate: Record<string, HabitEntry | undefined>,
  options: PeriodOptions
): number {
  let cursor = todayKey;
  let streak = 0;
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);

  for (let guard = 0; guard < 3650; guard += 1) {
    if (cursor < habit.startDate) break;
    const entry = byDate[cursor];
    const hasReport = hasEntryReport(entry);
    const status = getHabitPeriodStatus(habit, entries, cursor, options);

    if (!hasReport) {
      if (cursor === todayKey) {
        cursor = addDays(cursor, -1);
        continue;
      }
      if (direction === 'at-most' && status.required === 0) {
        streak += 1;
        cursor = addDays(cursor, -1);
        continue;
      }
      break;
    }

    const decision = decisionForStatus(habit, todayKey, status);
    if (!decision.successDecided) break;

    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function getHabitStreak(
  habit: Habit,
  entries: HabitEntry[],
  todayKey: string,
  options: PeriodOptions = {}
): number {
  if (usesMultiDayCadence(habit)) {
    return cadenceGoalStreakForHabit(habit, entries, todayKey, options);
  }

  const byDate = Object.fromEntries(entries.map((entry) => [entry.entryDate, entry]));
  return windowStreakForHabit(habit, entries, todayKey, byDate, options);
}

export function getHomeHabitStatusSummary(
  habit: Habit,
  entries: HabitEntry[],
  todayKey: string,
  options: PeriodOptions = {}
): HomeHabitStatusSummary {
  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey, options);
  const currentBounds = getHabitPeriodBounds(habit, todayKey, options);
  const isDaily = currentBounds.start === currentBounds.end;
  const byDate = Object.fromEntries(entries.map((entry) => [entry.entryDate, entry]));
  const todayEntry = byDate[todayKey];
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);
  const hasTodayReport = hasEntryReport(todayEntry);
  const decision = decisionForStatus(habit, todayKey, currentStatus);
  const dueToday = (
    isHabitScheduledOnDate(habit, todayKey)
    && direction !== 'at-most'
    && currentStatus.end === todayKey
    && !decision.successDecided
    && !decision.failureDecided
  );

  const makeSummary = (
    statusKey: HabitStatusKey,
    statusLabel: string,
    statusTone: HomeTone,
    bucket: HomeHabitBucket
  ): HomeHabitStatusSummary => ({
    streak: usesMultiDayCadence(habit)
      ? cadenceGoalStreakForHabit(habit, entries, todayKey, options)
      : windowStreakForHabit(habit, entries, todayKey, byDate, options),
    bucket,
    statusKey,
    statusLabel,
    statusTone,
    sectionLabel: bucket === 'due-today' ? 'Due Today' : bucket === 'behind' ? 'Behind' : 'Current',
    sectionTone: bucket === 'due-today' ? 'warning' : bucket === 'behind' ? 'error' : 'neutral',
    surfaceTone: decision.successDecided ? 'success' : bucket === 'behind' ? 'error' : bucket === 'due-today' ? 'warning' : 'neutral',
    sortRank: bucket === 'due-today' ? 0 : bucket === 'on-track' ? 1 : 2,
    needsAttention: bucket !== 'on-track',
    isBinaryGoal: isBinaryGoalHabit(habit)
  });

  if (direction === 'at-most') {
    if (currentStatus.required != null && currentStatus.actual > currentStatus.required) {
      return makeSummary('behind-goal', 'Over limit', 'error', 'behind');
    }
    if (decision.successDecided) {
      return makeSummary('under-cap', 'Within limit', 'success', 'on-track');
    }
    if (currentStatus.actual > 0) {
      return makeSummary('at-risk', 'In progress', 'warning', 'on-track');
    }
    return makeSummary('under-cap', 'No entries', 'neutral', 'on-track');
  }

  if (decision.failureDecided) {
    return makeSummary('behind-goal', 'Goal missed', 'error', 'behind');
  }

  if (decision.successDecided) {
    return makeSummary('on-track', 'Goal met', 'success', 'on-track');
  }

  if (dueToday) {
    return makeSummary(
      hasTodayReport ? 'at-risk' : 'not-logged-today',
      'Due today',
      'warning',
      'due-today'
    );
  }

  if (currentStatus.actual > 0) {
    return makeSummary('at-risk', 'In progress', 'warning', 'on-track');
  }

  if (isDaily && !hasTodayReport) {
    return makeSummary('not-logged-today', 'No entries', 'neutral', 'on-track');
  }

  return makeSummary('open-period', 'No entries', 'neutral', 'on-track');
}

export function toHomeHabitSummaryItem(
  habit: Habit,
  cadenceLabel: string,
  status: HomeHabitStatusSummary
): HomeHabitSummaryItem {
  return {
    habitId: habit.id,
    title: habit.title,
    cadenceLabel,
    streak: status.streak,
    statusLabel: status.statusLabel,
    statusTone: status.statusTone,
    bucket: status.bucket
  };
}
