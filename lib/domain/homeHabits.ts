/**
 * Invariants:
 * Home and habit lists share exactly four statuses: Due today / Ongoing / Completed / Goal missed (HABIT_STATUS_LABELS); progress amounts and daily outcomes are not extra statuses.
 * A limit goal is missed as soon as it is exceeded (checked before due-today) and completes only after its window closes. A once-daily minimum is missed when remaining eligible days cannot reach it. With missedEntryMode 'neutral' and no reports, a goal is never decided. Goals not yet started are Ongoing.
 * Due today = remaining action or a required report today. Reporting stays available and corrections may change the result.
 */
import { isSingleDayBinaryHabit, type Habit, type HabitEntry } from './habits';
import { formatSingleDayBinaryProgressLabel, getHabitPeriodBounds, getHabitPeriodStatus, getHabitPeriodStackState } from './habitProgress';
import { habitPausedOnDate, latestHabitResumeDate } from './habitArchive';
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeTone } from './home';
import { formatNumberTrim, formatTimeProgressDuration } from './timeDisplay';

type PeriodOptions = {
  weekStartsOn?: number;
};

export const HABIT_STATUS_LABELS: Record<HomeHabitBucket, string> = {
  'due-today': 'Due today',
  'in-progress': 'Ongoing',
  completed: 'Completed',
  behind: 'Missed'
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
  undecided: boolean;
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
      return {
        text: formatTimeProgressDuration(value, measured.timeFormat, measured.goalUnit || measured.unit),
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

export function formatHomeHabitProgressLabel(
  habit: Habit,
  actual: number,
  required: number | null,
  hasReports: boolean
): string {
  const binaryLabel = formatSingleDayBinaryProgressLabel(habit, actual, hasReports);
  if (binaryLabel) return binaryLabel;

  const direction = normalizeHabitDirection(habit.currentConfig?.direction);

  if (required == null) {
    return formatCompactToken(compactValueTokenForHabit(habit, actual));
  }

  if (direction === 'at-most' && required <= 0) {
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
  return isSingleDayBinaryHabit(habit)
    && normalizeHabitDirection(config.direction) === 'at-most';
}

export function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;
  if (habitPausedOnDate(habit, dateKey)) return false;
  return true;
}

function remainingSchedulableDaysInWindow(habit: Habit, todayKey: string, windowStart: string, windowEnd: string, entries: HabitEntry[]): number {
  const start = todayKey > windowStart ? todayKey : windowStart;
  if (start > windowEnd) return 0;

  const reportedDays = new Set(entries.filter(hasEntryReport).map(entry => entry.entryDate));

  let count = 0;
  let cursor = start;
  for (let guard = 0; guard < 400 && cursor <= windowEnd; guard += 1) {
    if (isHabitScheduledOnDate(habit, cursor) && !reportedDays.has(cursor)) count += 1;
    cursor = addDays(cursor, 1);
  }
  return count;
}

function lastSchedulableDayInWindow(habit: Habit, windowStart: string, windowEnd: string): string | null {
  let cursor = habit.endDate && habit.endDate < windowEnd ? habit.endDate : windowEnd;
  const start = habit.startDate > windowStart ? habit.startDate : windowStart;
  for (let guard = 0; guard < 400 && cursor >= start; guard += 1) {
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

export function getHabitPeriodDecision(habit: Habit, entries: HabitEntry[], status: ReturnType<typeof getHabitPeriodStatus>, todayKey: string): HabitDecisionState {
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);
  const windowEnd = habit.endDate && habit.endDate < status.end ? habit.endDate : status.end;
  const windowClosed = windowEnd < todayKey;

  const decision = (successDecided: boolean, failureDecided: boolean): HabitDecisionState => ({
    successDecided,
    failureDecided,
    undecided: !successDecided && !failureDecided
  });

  if (status.required == null || status.start > todayKey || habit.startDate > todayKey) {
    return decision(false, false);
  }

  if (direction === 'at-most') {
    const failureDecided = status.actual > status.required;
    const successDecided = !failureDecided
      && windowClosed
      && (habit.missedEntryMode !== 'neutral' || status.hasReports);
    return decision(successDecided, failureDecided);
  }

  const successDecided = status.actual >= status.required;
  // A reported once-daily outcome consumes that day's opportunity. Corrections
  // remain possible, but partial progress cannot create more days in this window.
  const unreachable = !successDecided && !windowClosed && isBoundedAtLeastBinaryGoal(habit)
    && status.required - status.actual > remainingSchedulableDaysInWindow(habit, todayKey, status.start, status.end, entries);
  const failureDecided = !successDecided && (unreachable
    || (windowClosed && (habit.missedEntryMode !== 'neutral' || status.hasReports)));

  return decision(successDecided, failureDecided);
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
  const resumeDate = latestHabitResumeDate(habit);

  for (let guard = 0; guard < 365; guard += 1) {
    if (cursor < habit.startDate) break;
    const bounds = getHabitPeriodBounds(habit, cursor, options);
    if (resumeDate && bounds.start < resumeDate) break;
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
  const resumeDate = latestHabitResumeDate(habit);

  for (let guard = 0; guard < 3650; guard += 1) {
    if (cursor < habit.startDate) break;
    if ((resumeDate && cursor < resumeDate) || habitPausedOnDate(habit, cursor)) break;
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

    const decision = getHabitPeriodDecision(habit, entries, status, todayKey);
    // Today is still open: an undecided report (an "at most" habit within its limit, partial "at least" progress)
    // neither counts nor ends the streak; only a decided failure does.
    if (cursor === todayKey && !decision.successDecided && !decision.failureDecided) {
      cursor = addDays(cursor, -1);
      continue;
    }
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
  const byDate = Object.fromEntries(entries.map((entry) => [entry.entryDate, entry]));
  const todayEntry = byDate[todayKey];
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);
  const hasTodayReport = hasEntryReport(todayEntry);
  const decision = getHabitPeriodDecision(habit, entries, currentStatus, todayKey);
  const lastScheduledDay = lastSchedulableDayInWindow(habit, currentBounds.start, currentBounds.end);
  const isLastSchedulableDay = lastScheduledDay === todayKey;
  const remainingNeeded = currentStatus.required == null
    ? 0
    : Math.max(0, currentStatus.required - currentStatus.actual);
  const isBoundedBinaryAtLeast = isBoundedAtLeastBinaryGoal(habit);
  const remainingAfterToday = isBoundedBinaryAtLeast
    ? remainingSchedulableDaysInWindow(habit, addDays(todayKey, 1), currentBounds.start, currentBounds.end, entries)
    : 0;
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
    statusTone: HomeTone,
    bucket: HomeHabitBucket
  ): HomeHabitStatusSummary => ({
    streak: usesMultiDayCadence(habit)
      ? cadenceGoalStreakForHabit(habit, entries, todayKey, options)
      : windowStreakForHabit(habit, entries, todayKey, byDate, options),
    bucket,
    statusKey,
    statusLabel: HABIT_STATUS_LABELS[bucket],
    statusTone,
    sectionLabel: HABIT_STATUS_LABELS[bucket],
    sectionTone: bucket === 'due-today' ? 'warning' : bucket === 'completed' ? 'success' : bucket === 'behind' ? 'error' : 'neutral',
    surfaceTone: bucket === 'completed' ? 'success' : bucket === 'behind' ? 'error' : bucket === 'due-today' ? 'warning' : 'neutral',
    sortRank: bucket === 'due-today' ? 0 : bucket === 'in-progress' ? 1 : bucket === 'completed' ? 2 : 3,
    needsAttention: bucket === 'due-today' || bucket === 'behind',
    isBinaryGoal: isBinaryGoalHabit(habit)
  });

  if (currentStatus.required == null || currentBounds.start > todayKey || habit.startDate > todayKey) {
    return makeSummary('open-period', 'neutral', 'in-progress');
  }

  if (direction === 'at-most') {
    if (currentStatus.required != null && currentStatus.actual > currentStatus.required) {
      return makeSummary('behind-goal', 'error', 'behind');
    }
    if (dueToday) {
      return makeSummary('not-logged-today', 'warning', 'due-today');
    }
    if (decision.successDecided) {
      return makeSummary('completed', 'success', 'completed');
    }
    if (currentStatus.hasReports) {
      return makeSummary('under-cap', 'neutral', 'in-progress');
    }
    return makeSummary('open-period', 'neutral', 'in-progress');
  }

  if (decision.failureDecided) {
    return makeSummary('behind-goal', 'error', 'behind');
  }

  if (decision.successDecided) {
    return makeSummary('completed', 'success', 'completed');
  }

  if (dueToday) {
    return makeSummary(
      hasTodayReport ? 'at-risk' : 'not-logged-today',
      'warning',
      'due-today'
    );
  }

  if (currentStatus.actual > 0) {
    return makeSummary('at-risk', 'neutral', 'in-progress');
  }

  return makeSummary('open-period', 'neutral', 'in-progress');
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
    progressLabel: formatHomeHabitProgressLabel(habit, progress.actual, progress.required, progress.hasReports),
    progressTone: status.bucket === 'behind' ? 'error' : progressToneForHabit(habit, progress.actual, progress.color)
  };
}
