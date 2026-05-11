import type { Habit, HabitEntry } from './habits';
import { getHabitPeriodBounds, getHabitPeriodStatus, getHabitPeriodStackState } from './habitProgress';
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeTone } from './home';
import { formatNumberTrim, formatTimeSecondsSmart, formatTimeUnitShort } from './timeDisplay';

type PeriodOptions = {
  weekStartsOn?: number;
};

type HabitStatusKey =
  | 'completed'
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

type CompactValueToken = {
  text: string;
  hint: string | null;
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

function formatCompactNumber(value: number): string {
  return formatNumberTrim(value, 1);
}

function isSingleCheckAvoidHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(
    config?.trackingMode === 'boolean'
    && config.boolean
    && config.boolean.oncePerDay
    && (config.boolean.count || 1) === 1
    && (config.boolean.interval || 1) === 1
    && config.boolean.unit === 'day'
    && normalizeHabitDirection(config.direction) === 'at-most'
  );
}

function compactValueTokenForHabit(habit: Habit, value: number): CompactValueToken {
  const config = habit.currentConfig;
  if (!config) {
    return { text: formatCompactNumber(value), hint: null };
  }

  if (config.trackingMode === 'boolean' && config.boolean) {
    return { text: String(Math.max(0, Math.round(value))), hint: null };
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const measured = config.measured;

    if (measured.category === 'time') {
      const preferredUnit = formatTimeUnitShort(measured.goalUnit || measured.unit || measured.timeFormat || null);
      if (preferredUnit === 'm' || preferredUnit === 'h') {
        const divisor = preferredUnit === 'm' ? 60 : 3600;
        return {
          text: formatCompactNumber(value / divisor),
          hint: preferredUnit
        };
      }

      return {
        text: formatTimeSecondsSmart(value, measured.timeFormat),
        hint: null
      };
    }

    if (measured.category === 'count') {
      return { text: String(Math.max(0, Math.round(value))), hint: null };
    }

    return {
      text: formatCompactNumber(value),
      hint: measured.goalUnit || measured.unit || null
    };
  }

  return { text: formatCompactNumber(value), hint: null };
}

function formatCompactToken(token: CompactValueToken, includeHint = true): string {
  const hint = includeHint ? token.hint?.trim() : null;
  if (!hint) return token.text;
  return `${token.text}${hint.length <= 1 ? '' : ' '}${hint}`;
}

function formatHomeProgressLabel(habit: Habit, actual: number, required: number | null): string {
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);

  if (required == null) {
    return formatCompactToken(compactValueTokenForHabit(habit, actual));
  }

  if (direction === 'at-most' && required <= 0) {
    if (isSingleCheckAvoidHabit(habit)) {
      return actual > 0 ? 'Logged' : 'Clear';
    }
    return formatCompactToken(compactValueTokenForHabit(habit, actual));
  }

  const actualToken = compactValueTokenForHabit(habit, actual);
  const requiredToken = compactValueTokenForHabit(habit, required);

  if (actualToken.hint && actualToken.hint === requiredToken.hint) {
    return `${actualToken.text}/${formatCompactToken(requiredToken)}`;
  }

  return `${formatCompactToken(actualToken)}/${formatCompactToken(requiredToken)}`;
}

function progressToneForHabit(
  habit: Habit,
  actual: number,
  tone: 'success' | 'warning' | 'error' | 'neutral'
): HomeTone {
  if (normalizeHabitDirection(habit.currentConfig?.direction) === 'at-least' && actual <= 0) {
    return 'neutral';
  }
  return tone;
}

function outlineToneForHabit(status: HomeHabitStatusSummary): HomeTone {
  return status.surfaceTone;
}

export function normalizeHabitDirection(direction: unknown): 'at-least' | 'at-most' {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
}

export function isBinaryGoalHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(config?.trackingMode === 'boolean' && config.boolean?.oncePerDay && (config.boolean.count || 1) === 1);
}

function isBoundedAtLeastBinaryGoal(habit: Habit): boolean {
  const config = habit.currentConfig;
  if (!config || config.trackingMode !== 'boolean' || !config.boolean) return false;
  if (!config.boolean.oncePerDay) return false;
  return normalizeHabitDirection(config.direction) === 'at-least';
}

function isBoundedAtMostBinaryGoal(habit: Habit): boolean {
  const config = habit.currentConfig;
  if (!config || config.trackingMode !== 'boolean' || !config.boolean) return false;
  if (!config.boolean.oncePerDay) return false;
  return normalizeHabitDirection(config.direction) === 'at-most';
}

export function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;
  return true;
}

function remainingSchedulableDaysInWindow(habit: Habit, todayKey: string, windowStart: string, windowEnd: string): number {
  const start = todayKey > windowStart ? todayKey : windowStart;
  if (start > windowEnd) return 0;

  let count = 0;
  let cursor = start;
  for (let guard = 0; guard < 400; guard += 1) {
    if (cursor > windowEnd) break;
    if (isHabitScheduledOnDate(habit, cursor)) count += 1;
    cursor = addDays(cursor, 1);
  }
  return count;
}

function lastSchedulableDayInWindow(habit: Habit, windowStart: string, windowEnd: string): string | null {
  let cursor = windowEnd;
  for (let guard = 0; guard < 400; guard += 1) {
    if (cursor < windowStart) break;
    if (isHabitScheduledOnDate(habit, cursor)) return cursor;
    cursor = addDays(cursor, -1);
  }
  return null;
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
  const lastScheduledDay = lastSchedulableDayInWindow(habit, currentBounds.start, currentBounds.end);
  const isLastSchedulableDay = lastScheduledDay === todayKey;
  const remainingNeeded = currentStatus.required == null
    ? 0
    : Math.max(0, currentStatus.required - currentStatus.actual);
  const remainingIncludingToday = remainingSchedulableDaysInWindow(habit, todayKey, currentBounds.start, currentBounds.end);
  const remainingAfterToday = remainingSchedulableDaysInWindow(habit, addDays(todayKey, 1), currentBounds.start, currentBounds.end);
  const isBoundedBinaryAtLeast = isBoundedAtLeastBinaryGoal(habit);
  const hasExplicitNegativeBinaryAtLeastReport = (
    isBoundedBinaryAtLeast
    && hasTodayReport
    && currentStatus.actual <= 0
    && !decision.successDecided
    && !decision.failureDecided
  );
  const dueTodayAtLeastBoundedBinary = (
    isBoundedBinaryAtLeast
    && isHabitScheduledOnDate(habit, todayKey)
    && remainingNeeded > 0
    && remainingNeeded > remainingAfterToday
    && !hasTodayReport
    && !decision.successDecided
    && !decision.failureDecided
  );
  const dueTodayAtLeastWindowEnd = (
    !isBoundedBinaryAtLeast
    && isHabitScheduledOnDate(habit, todayKey)
    && isLastSchedulableDay
    && !decision.successDecided
    && !decision.failureDecided
  );
  const dueTodayAtLeast = isBoundedBinaryAtLeast ? dueTodayAtLeastBoundedBinary : dueTodayAtLeastWindowEnd;
  const dueTodayAtMostBinary = (
    isBoundedAtMostBinaryGoal(habit)
    && isHabitScheduledOnDate(habit, todayKey)
    && habit.missedEntryMode !== 'not-done'
    && !hasTodayReport
    && !decision.successDecided
    && !decision.failureDecided
  );
  const dueTodayAtMostWindowEnd = (
    isHabitScheduledOnDate(habit, todayKey)
    && isLastSchedulableDay
    && habit.missedEntryMode !== 'not-done'
    && !decision.successDecided
    && !decision.failureDecided
    && !currentStatus.hasReports
  );
  const dueTodayAtMost = isBoundedAtMostBinaryGoal(habit) ? dueTodayAtMostBinary : dueTodayAtMostWindowEnd;
  const dueToday = direction === 'at-most' ? dueTodayAtMost : dueTodayAtLeast;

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
    sectionLabel: bucket === 'due-today'
      ? 'Due Today'
      : bucket === 'in-progress'
        ? 'In Progress'
        : bucket === 'completed'
          ? 'Completed'
          : 'Behind',
    sectionTone: bucket === 'due-today' ? 'warning' : bucket === 'completed' ? 'success' : bucket === 'behind' ? 'error' : 'neutral',
    surfaceTone: bucket === 'completed' ? 'success' : bucket === 'behind' ? 'error' : bucket === 'due-today' ? 'warning' : 'neutral',
    sortRank: bucket === 'due-today' ? 0 : bucket === 'in-progress' ? 1 : bucket === 'completed' ? 2 : 3,
    needsAttention: bucket === 'due-today' || bucket === 'behind',
    isBinaryGoal: isBinaryGoalHabit(habit)
  });

  if (direction === 'at-most') {
    const atMostWithinLimitWithReports = (
      currentStatus.required != null
      && currentStatus.hasReports
      && currentStatus.actual <= currentStatus.required
    );
    const atMostWindowCanBeCompletedNow = atMostWithinLimitWithReports && isLastSchedulableDay;

    if (currentStatus.required != null && currentStatus.actual > currentStatus.required) {
      return makeSummary('behind-goal', 'Over limit', 'error', 'behind');
    }
    if (dueToday) {
      return makeSummary('not-logged-today', 'Due today', 'warning', 'due-today');
    }
    // At-most windows should only show completed on their last schedulable day.
    // Earlier in the window, keep progress as in-progress even if currently under cap.
    if (atMostWindowCanBeCompletedNow) {
      return makeSummary('completed', 'Completed', 'success', 'completed');
    }
    if (decision.successDecided) {
      return makeSummary('completed', 'Completed', 'success', 'completed');
    }
    if (currentStatus.hasReports) {
      return makeSummary('under-cap', 'Within limit', 'neutral', 'in-progress');
    }
    return makeSummary('open-period', 'No entries', 'neutral', 'in-progress');
  }

  if (decision.failureDecided) {
    return makeSummary('behind-goal', 'Goal missed', 'error', 'behind');
  }

  if (decision.successDecided) {
    return makeSummary('completed', 'Completed', 'success', 'completed');
  }

  const isIrreversiblyBehindBoundedBinary = (
    isBoundedAtLeastBinaryGoal(habit)
    && currentStatus.required != null
    && remainingNeeded > 0
    && remainingNeeded > remainingIncludingToday
  );
  if (isIrreversiblyBehindBoundedBinary) {
    return makeSummary('behind-goal', 'Goal no longer reachable', 'error', 'behind');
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
    return makeSummary('at-risk', 'In progress', 'neutral', 'in-progress');
  }

  if (hasExplicitNegativeBinaryAtLeastReport) {
    return makeSummary('at-risk', 'Not done', 'neutral', 'in-progress');
  }

  if (isDaily && !hasTodayReport) {
    return makeSummary('not-logged-today', 'No entries', 'neutral', 'in-progress');
  }

  return makeSummary('open-period', 'No entries', 'neutral', 'in-progress');
}

export function toHomeHabitSummaryItem(
  habit: Habit,
  entries: HabitEntry[],
  todayKey: string,
  cadenceLabel: string,
  status: HomeHabitStatusSummary,
  options: PeriodOptions = {}
): HomeHabitSummaryItem {
  const progress = getHabitPeriodStackState(habit, entries, todayKey, todayKey, options);
  return {
    habitId: habit.id,
    title: habit.title,
    cadenceLabel,
    streak: status.streak,
    statusLabel: status.statusLabel,
    statusTone: status.statusTone,
    bucket: status.bucket,
    outlineTone: outlineToneForHabit(status),
    progressFill: progress.fill,
    progressLabel: formatHomeProgressLabel(habit, progress.actual, progress.required),
    progressTone: progressToneForHabit(habit, progress.actual, progress.color)
  };
}
