import { isSingleDayBinaryHabit, type HabitEntry, type HabitGoalDirection, type Habit } from './habits';
import { habitPausedOnDate, habitPeriodCrossesPause } from './habitArchive';
import { normalizeWeekStartsOn, startOfWeekDateUTC } from './weekStart';

export type HabitTileColor = 'success' | 'warning' | 'error' | 'neutral';

export type HabitTileState = {
  color: HabitTileColor;
  /**
   * Optional fill amount between 0 and 1.
   * Used for measured goals to show partial progress.
   */
  fill?: number;
  /**
   * Optional small badge text (typically a number) rendered in the tile.
   */
  badge?: string | null;
  /**
   * True when an at-least goal has been exceeded (value > goal).
   */
  exceeded?: boolean;
};

export type HabitPeriodStatus = {
  start: string;
  end: string;
  /**
   * Aggregated numeric value across the period.
   * For boolean habits this is the total count.
   * For measured habits this is the aggregated numeric value in the
   * same logical unit as the goal (or seconds for time-parts).
   */
  actual: number;
  /**
   * Required value for the period, based on goal.
   * null when the goal is not well-defined for aggregation.
   */
  required: number | null;
  /**
   * Whether the goal is satisfied for the period.
   * null when the notion of satisfaction does not apply.
   */
  satisfied: boolean | null;
  /**
   * Whether the user has explicitly reported any value in this period.
   * A report includes an explicit 0.
   */
  hasReports: boolean;
};

function hasHabitEntryReport(entry: HabitEntry | undefined): boolean {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
}

/**
 * Daily one-check habits record a binary outcome, not progress toward a
 * numeric target. An "Avoid" check has an effective cap of zero for goal
 * evaluation, but that internal value must not surface as a 1/0 fraction.
 */
export function formatSingleDayBinaryProgressLabel(
  habit: Pick<Habit, 'currentConfig'>,
  actual: number,
  hasReports: boolean
): string | null {
  if (!isSingleDayBinaryHabit(habit)) return null;

  const direction = normalizeDirection(habit.currentConfig?.direction as HabitGoalDirection);
  if (!hasReports) return 'Not logged';
  if (direction === 'at-most') return actual > 0 ? 'Not avoided' : 'Avoided';
  return actual > 0 ? 'Done' : 'Not done';
}

export type HabitPeriodStackState = {
  start: string;
  end: string;
  color: HabitTileColor;
  /**
   * Fill amount between 0 and 1 used for stacked progress visuals.
   * Derived from actual/required when required is known.
   */
  fill: number;
  actual: number;
  required: number | null;
  hasReports: boolean;
  exceeded?: boolean;
};

export type HabitAggregateVisualInput = {
  start: string;
  end: string;
  actual: number;
  required: number | null;
  hasReports: boolean;
  direction: HabitGoalDirection | string | undefined | null;
  missedEntryMode: Habit['missedEntryMode'];
  todayKey: string;
};

type HabitPeriodOptions = {
  weekStartsOn?: number;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function dateKeyToDate(key: string): Date {
  const [yStr = '0', mStr = '1', dStr = '1'] = key.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

function daysInMonthUTC(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function addMonthsClampedUTC(base: Date, months: number): Date {
  const baseYear = base.getUTCFullYear();
  const baseMonth = base.getUTCMonth();
  const baseDay = base.getUTCDate();

  const rawMonth = baseMonth + months;
  const year = baseYear + Math.floor(rawMonth / 12);
  const month = ((rawMonth % 12) + 12) % 12;
  const day = Math.min(baseDay, daysInMonthUTC(year, month));
  return new Date(Date.UTC(year, month, day));
}

function clampFill(value: number | undefined): number | undefined {
  if (value == null || Number.isNaN(value)) return undefined;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function normalizeDirection(dir: HabitGoalDirection | string | undefined | null): HabitGoalDirection {
  const raw = (dir || '').toString().toLowerCase().replace(/_/g, '-').trim();
  if (raw === 'at-most' || raw === 'most' || raw === 'max' || raw === '<=') return 'at-most';
  return 'at-least';
}

function isToday(dateKey: string, todayKey: string): boolean {
  return dateKey === todayKey;
}

function isPast(dateKey: string, todayKey: string): boolean {
  return dateKey < todayKey;
}

/**
 * Derive the day-level visual state for a habit on a specific date.
 * This follows the mapping described in the product spec:
 * - Boolean "limit to" vs "at least"
 * - Measured "limit to" vs "at least"
 * - Missed entries treated as neutral or not-done based on missedEntryMode.
 */
export function getHabitDayTileState(
  habit: Habit,
  entry: HabitEntry | undefined,
  dateKey: string,
  todayKey: string
): HabitTileState {
  const config = habit.currentConfig;
  if (!config) return { color: 'neutral' };

  // Outside habit active window → neutral
  if (dateKey < habit.startDate || (habit.endDate && dateKey > habit.endDate)
    || (habitPausedOnDate(habit, dateKey) && !hasHabitEntryReport(entry))) {
    return { color: 'neutral' };
  }

  const today = isToday(dateKey, todayKey);
  const past = isPast(dateKey, todayKey);
  const hasReport = hasHabitEntryReport(entry);
  const direction = normalizeDirection(config.direction as HabitGoalDirection);

  // Boolean habits ---------------------------------------------------------
  if (config.trackingMode === 'boolean' && config.boolean) {
    const goal = config.boolean.count || 1;
    const missedIsNotDone = habit.missedEntryMode === 'not-done';
    const oncePerDay = Boolean((config.boolean as any).oncePerDay);
    let val = entry?.valueCount ?? 0;

    if (!hasReport) {
      if (today) {
        // Today + no entry → neutral, no badge
        return { color: 'neutral', badge: null };
      }
      if (past && missedIsNotDone) {
        // Past + not-done → treat as 0 with status
        val = 0;
      } else {
        // Past + neutral, or future → neutral
        return { color: 'neutral', badge: null };
      }
    }

    if (oncePerDay && direction === 'at-least') {
      return val > 0 ? { color: 'success', badge: null } : { color: 'error', badge: null };
    }

    if (oncePerDay && direction === 'at-most' && isSingleDayBinaryHabit(habit)) {
      // A daily "Avoid" check is the one zero-target binary case: explicitly
      // avoiding is success, while reporting that it happened is failure.
      return val > 0 ? { color: 'error', badge: null } : { color: 'success', badge: null };
    }

    // Now we have an effective value to evaluate.
    if (direction === 'at-least') {
      if (val <= 0) {
        return { color: 'error', badge: '0' };
      }
      if (val < goal) {
        return { color: 'warning', badge: String(val) };
      }
      return { color: 'success', badge: String(val), exceeded: val > goal };
    }

    // at-most
    if (val <= goal) {
      return { color: 'success', badge: String(val) };
    }
    return { color: 'error', badge: String(val) };
  }

  // Measured habits --------------------------------------------------------
  if (config.trackingMode === 'measured' && config.measured) {
    const m = config.measured;
    const missedIsNotDone = habit.missedEntryMode === 'not-done';
    const hasReport = hasHabitEntryReport(entry);
    const val = getMeasuredEntryValue(entry, m);
    const badge =
      m.category === 'count' ? String(hasReport ? (entry?.valueCount ?? 0) : 0) : null;

    if (!hasReport) {
      if (today) {
        return { color: 'neutral', fill: 0, badge: null };
      }
      if (!past || !missedIsNotDone) {
        return { color: 'neutral', fill: 0, badge: null };
      }
      // Past + not-done → treat as 0
    }

    if (direction === 'at-least') {
      // We only compute fractional fill when there is a numeric goal.
      const numericGoal = getMeasuredGoalNumeric(m);
      if (numericGoal == null) {
        // No clear numeric goal → treat as neutral when 0, success otherwise.
        if (!val || val <= 0) return { color: 'error', fill: 0, badge };
        return { color: 'success', fill: 1, badge };
      }

      if (!val || val <= 0) {
        // 0: red outline (no progress)
        return { color: 'error', fill: 0, badge };
      }
      if (val < numericGoal) {
        // Partial: yellow with proportional fill
        return {
          color: 'warning',
          fill: clampFill(val / (numericGoal || 1)),
          badge
        };
      }
      // Met or exceeded: green full
      return { color: 'success', fill: 1, badge, exceeded: val > numericGoal };
    }

    // direction === 'at-most'
    const numericGoal = getMeasuredGoalNumeric(m);
    if (numericGoal == null || numericGoal <= 0) {
      // No numeric goal: treat 0 as success, non-zero as error.
      if (!val || val <= 0) return { color: 'success', fill: 0, badge };
      return { color: 'error', fill: 1, badge };
    }

    if (!val || val <= numericGoal) {
      // Within limit: green fill proportional to usage vs cap (0–100%).
      return { color: 'success', fill: clampFill(val / numericGoal) ?? 0, badge };
    }

    // Over the cap: represent 100–200% as a red fill (0–100%).
    // At 200%+ usage, fill saturates to 1 (full red).
    const ratio = val / numericGoal;
    const overFill = clampFill(ratio - 1) ?? 1;
    return { color: 'error', fill: overFill, badge };
  }

  return { color: 'neutral' };
}

/**
 * Compute the period [start, end] that contains dateKey for a given habit.
 * - For boolean habits, we use boolean.interval + boolean.unit.
 * - For measured habits, we use measured.cadenceInterval + cadenceUnit.
 */
export function getHabitPeriodBounds(
  habit: Habit,
  dateKey: string,
  options: HabitPeriodOptions = {}
): { start: string; end: string } {
  const config = habit.currentConfig;
  if (!config) {
    return { start: dateKey, end: dateKey };
  }

  const useBooleanCadence = config.trackingMode === 'boolean' && config.boolean;
  const useMeasuredCadence = config.trackingMode === 'measured' && config.measured;

  let interval = 1;
  let unit: 'day' | 'week' | 'month' = 'day';

  if (useBooleanCadence && config.boolean) {
    interval = config.boolean.interval || 1;
    unit = config.boolean.unit || 'day';
  } else if (useMeasuredCadence && config.measured) {
    interval = config.measured.cadenceInterval || 1;
    unit = config.measured.cadenceUnit || 'day';
  }

  const startDate = dateKeyToDate(habit.startDate);
  const target = dateKeyToDate(dateKey);

  if (unit === 'day') {
    const diff = Math.max(0, Math.floor((target.getTime() - startDate.getTime()) / MS_PER_DAY));
    const periodIndex = Math.floor(diff / interval);
    const periodStart = addDays(startDate, periodIndex * interval);
    const periodEnd = addDays(periodStart, interval - 1);
    return {
      start: formatDateKey(periodStart),
      end: formatDateKey(periodEnd)
    };
  }

  if (unit === 'week') {
    if (interval === 1) {
      // Calendar week (preference-aware), independent of habit start.
      const weekStartsOn = normalizeWeekStartsOn(options.weekStartsOn);
      const periodStart = startOfWeekDateUTC(target, weekStartsOn);
      const periodEnd = addDays(periodStart, 6);
      return {
        start: formatDateKey(periodStart),
        end: formatDateKey(periodEnd)
      };
    }

    // Multi-week cadences remain anchored to habit.startDate.
    const spanDays = interval * 7;
    const diff = Math.max(0, Math.floor((target.getTime() - startDate.getTime()) / MS_PER_DAY));
    const periodIndex = Math.floor(diff / spanDays);
    const periodStart = addDays(startDate, periodIndex * spanDays);
    const periodEnd = addDays(periodStart, spanDays - 1);
    return {
      start: formatDateKey(periodStart),
      end: formatDateKey(periodEnd)
    };
  }

  // month-based cadence
  const targetYear = target.getUTCFullYear();
  const targetMonth = target.getUTCMonth();

  if (unit === 'month' && interval === 1) {
    // Calendar month: first to last day of that month.
    const periodStart = new Date(Date.UTC(targetYear, targetMonth, 1));
    const periodEnd = new Date(Date.UTC(targetYear, targetMonth + 1, 0));
    return {
      start: formatDateKey(periodStart),
      end: formatDateKey(periodEnd)
    };
  }

  // Multi-month cadences remain anchored to habit.startDate.
  const startYear = startDate.getUTCFullYear();
  const startMonth = startDate.getUTCMonth();
  const monthsDiff = (targetYear - startYear) * 12 + (targetMonth - startMonth);
  let periodIndex = Math.max(0, Math.floor(monthsDiff / interval));

  let periodStart = addMonthsClampedUTC(startDate, periodIndex * interval);
  // If we're early in a month relative to the anchored start day (e.g. start=31st),
  // the rough month diff can point at the next window; step back to the correct one.
  if (periodIndex > 0 && target.getTime() < periodStart.getTime()) {
    periodIndex -= 1;
    periodStart = addMonthsClampedUTC(startDate, periodIndex * interval);
  }
  const nextPeriodStart = addMonthsClampedUTC(startDate, (periodIndex + 1) * interval);
  const periodEnd = addDays(nextPeriodStart, -1);

  return {
    start: formatDateKey(periodStart),
    end: formatDateKey(periodEnd)
  };
}

/**
 * Aggregate entries across the habit's cadence period containing dateKey,
 * returning total value and whether the goal is satisfied for that period.
 */
export function getHabitPeriodStatus(
  habit: Habit,
  entries: HabitEntry[],
  dateKey: string,
  options: HabitPeriodOptions = {}
): HabitPeriodStatus {
  const config = habit.currentConfig;
  if (!config) {
    return { start: dateKey, end: dateKey, actual: 0, required: null, satisfied: null, hasReports: false };
  }

  const { start, end } = getHabitPeriodBounds(habit, dateKey, options);
  const inPeriod = entries.filter((e) => e.entryDate >= start && e.entryDate <= end);
  const reportedInPeriod = inPeriod.filter((e) => hasHabitEntryReport(e));
  const hasReports = reportedInPeriod.length > 0;
  const paused = habitPeriodCrossesPause(habit, start, end)
    && !(start === end && reportedInPeriod.length > 0);
  const direction = normalizeDirection(config.direction as HabitGoalDirection);

  // Boolean: sum valueCount across period
  if (config.trackingMode === 'boolean' && config.boolean) {
    const oncePerDay = Boolean((config.boolean as any).oncePerDay);
    const isDailySingleCheckAvoid =
      oncePerDay
      && direction === 'at-most'
      && (config.boolean.unit || 'day') === 'day'
      && (config.boolean.interval || 1) === 1
      && (config.boolean.count || 1) === 1;
    const goal = isDailySingleCheckAvoid ? 0 : (config.boolean.count || 1);
    const actual = reportedInPeriod.reduce((acc, e) => acc + (e.valueCount ?? 0), 0);
    let satisfied: boolean | null = null;
    if (direction === 'at-least') {
      satisfied = actual >= goal;
    } else {
      satisfied = actual <= goal;
    }
    return { start, end, actual, required: paused ? null : goal, satisfied: paused ? null : satisfied, hasReports };
  }

  // Measured: aggregate numeric based on category + time format
  if (config.trackingMode === 'measured' && config.measured) {
    const m = config.measured;
    const goalNum = getMeasuredGoalNumeric(m);
    const actual = reportedInPeriod.reduce((acc, e) => acc + getMeasuredEntryValue(e, m), 0);

    if (goalNum == null) {
      return { start, end, actual, required: null, satisfied: null, hasReports };
    }

    let satisfied: boolean | null = null;
    if (direction === 'at-least') {
      satisfied = actual >= goalNum;
    } else {
      satisfied = actual <= goalNum;
    }

    return { start, end, actual, required: paused ? null : goalNum, satisfied: paused ? null : satisfied, hasReports };
  }

  return { start, end, actual: 0, required: null, satisfied: null, hasReports };
}

/**
 * Map a habit's cadence period (covering dateKey) to a coarse visual
 * state for multi‑day grouping in the timeline. This does not affect
 * day‑level tiles; it is used only for the background band that
 * spans a period.
 *
 * Rules (aggregated over the period):
 * - At most:
 *   - error (red) as soon as the aggregated value exceeds the limit.
 *   - success (green) once the period is fully in the past and the
 *     aggregated value is within the limit.
 *   - neutral while the period is current or future and still
 *     within the limit.
 * - At least:
 *   - success (green) as soon as the aggregated value meets/exceeds
 *     the target.
 *   - warning (yellow) when aggregated value is > 0 but below the
 *     target, for both count and measured goals.
 *   - error (red) for past/current periods with 0 progress when
 *     missedEntryMode is 'not-done'; otherwise neutral.
 */
export function getHabitPeriodVisualState(
  habit: Habit,
  entries: HabitEntry[],
  dateKey: string,
  todayKey: string,
  options: HabitPeriodOptions = {}
): { start: string; end: string; color: HabitTileColor } {
  const config = habit.currentConfig;
  const base = getHabitPeriodStatus(habit, entries, dateKey, options);
  const { start, end, actual, required, hasReports } = base;

  if (!config || required == null) {
    return { start, end, color: 'neutral' };
  }

  return {
    start,
    end,
    color: getHabitAggregateVisualColor({
      start,
      end,
      actual,
      required,
      hasReports,
      direction: config.direction,
      missedEntryMode: habit.missedEntryMode,
      todayKey
    })
  };
}

/**
 * Resolve the visual tone for already-aggregated progress. Keeping this rule
 * independent from entry aggregation lets charts evaluate averaged buckets
 * against their averaged goal without voting over the source bars' colors.
 */
export function getHabitAggregateVisualColor(input: HabitAggregateVisualInput): HabitTileColor {
  const { start, end, actual, required, hasReports, missedEntryMode, todayKey } = input;
  if (required == null || !Number.isFinite(required)) return 'neutral';

  const direction = normalizeDirection(input.direction);
  const isFuture = start > todayKey;
  const isStrictPast = end < todayKey;

  if (isFuture) {
    return 'neutral';
  }

  if (direction === 'at-most') {
    if (actual > required) {
      // Over the limit → fail fast (even if the window isn't complete yet).
      return 'error';
    }

    // For avoid goals, an explicit in-range report is already "safe" and should
    // read as success even before the period fully closes.
    if (hasReports) {
      return 'success';
    }

    // Without an explicit report, keep the current/future period neutral until
    // the window fully closes.
    if (!isStrictPast) {
      return 'neutral';
    }

    return missedEntryMode === 'not-done' ? 'success' : 'neutral';
  }

  // direction === 'at-least'
  if (actual >= required) {
    // Met or exceeded: succeed immediately, even if window isn't complete yet.
    return 'success';
  }

  if (hasReports) {
    if (actual > 0) {
      return 'warning';
    }
    return 'error';
  }

  // Without an explicit report, keep the current period neutral until it is fully behind today.
  if (!isStrictPast) {
    return 'neutral';
  }

  // No explicit reports in this period → defer to neutral behavior, but only once it's in the past.
  if (missedEntryMode === 'not-done') {
    return 'error';
  }
  return 'neutral';
}

/**
 * Period-level stacked fill information used for visualizing progress
 * across cadence windows.
 */
export function getHabitPeriodStackState(
  habit: Habit,
  entries: HabitEntry[],
  dateKey: string,
  todayKey: string,
  options: HabitPeriodOptions = {}
): HabitPeriodStackState {
  const status = getHabitPeriodStatus(habit, entries, dateKey, options);
  const visual = getHabitPeriodVisualState(habit, entries, dateKey, todayKey, options);
  const config = habit.currentConfig;
  const direction = normalizeDirection(config?.direction as HabitGoalDirection);

  const required = status.required;
  const actual = status.actual;

  let fill = 0;
  if (required != null) {
    if (required <= 0) {
      fill = direction === 'at-most' && status.hasReports && actual <= required
        ? 1
        : actual > 0
          ? 1
          : 0;
    } else {
      if (direction === 'at-most') {
        const ratio = actual / required;
        // <= 100%: show usage fill (0–100%).
        // > 100%: exceeded cap, show full fill for a clearer "over limit" state.
        fill = ratio <= 1 ? (clampFill(ratio) ?? 0) : 1;
      } else {
        // at-least: show progress toward goal (0–100%).
        fill = clampFill(actual / required) ?? 0;
        if (status.hasReports && actual <= 0 && visual.color === 'error') {
          fill = 1;
        }
      }
    }
  }

  const exceeded = direction === 'at-least' && required != null && actual > required;
  return { ...visual, fill, actual, required, hasReports: status.hasReports, exceeded };
}

/**
 * Decide whether a period became satisfied after an update.
 * Used by the UI to trigger celebration animations exactly when a
 * confirm transitions a period from "not satisfied" to "satisfied".
 */
export function didHabitPeriodBecomeSatisfied(
  habit: Habit,
  before: HabitEntry[],
  after: HabitEntry[],
  dateKey: string,
  options: HabitPeriodOptions = {}
): boolean {
  const prev = getHabitPeriodStatus(habit, before, dateKey, options);
  const next = getHabitPeriodStatus(habit, after, dateKey, options);
  if (prev.satisfied === null || next.satisfied === null) return false;
  return prev.satisfied === false && next.satisfied === true;
}

// ---------------------------------------------------------------------------
// Measured helpers
// ---------------------------------------------------------------------------

type MeasuredConfig = NonNullable<NonNullable<Habit['currentConfig']>['measured']>;


function timePartsToSeconds(parts: { hh?: number | null; mm?: number | null; ss?: number | null }, fmt?: string | null) {
  if (!parts) return 0;
  const hh = parts.hh ?? 0;
  const mm = parts.mm ?? 0;
  const ss = parts.ss ?? 0;

  const format = (fmt || '').toLowerCase();
  if (format === 'mm:ss') {
    return mm * 60 + ss;
  }
  // hh:mm or hh:mm:ss (or unknown) → treat hh,mm,ss in standard positions.
  return hh * 3600 + mm * 60 + ss;
}

function timeNumberToSeconds(value: number, fmt?: string | null) {
  const format = (fmt || '').toLowerCase();
  if (format === 'minutes') return value * 60;
  if (format === 'hours') return value * 3600;
  // For parts-based formats we should prefer valueParts; if valueNumber is
  // provided anyway, treat it as seconds.
  return value;
}

/**
 * Convert a measured goal to a numeric scalar used for comparisons.
 * - Time (minutes/hours): convert goalValue to seconds.
 * - Time (parts): convert goalParts to seconds.
 * - Other measured: use goalValue directly.
 */
function getMeasuredGoalNumeric(m: MeasuredConfig): number | null {
  if (m.category === 'time') {
    const fmt = m.timeFormat;
    if (fmt === 'minutes' || fmt === 'hours') {
      if (m.goalValue == null) return null;
      return timeNumberToSeconds(m.goalValue, fmt);
    }
    // Parts-based formats (hh:mm, mm:ss, hh:mm:ss) – convert goalParts
    // into a scalar (seconds) so we can aggregate and compare over
    // multi-day windows.
    if (m.goalParts) {
      return timePartsToSeconds(m.goalParts, fmt);
    }
    return null;
  }

  // For "count" style measured goals we use everyCount when present.
  if (m.category === 'count') {
    if (m.everyCount != null) return m.everyCount;
    return null;
  }

  // Other measured categories rely on goalValue.
  if (m.goalValue == null) return null;
  return m.goalValue;
}

/**
 * Convert an entry's measured value into a numeric scalar consistent
 * with getMeasuredGoalNumeric for the same config.
 */
function getMeasuredEntryValue(entry: HabitEntry | undefined, m: MeasuredConfig): number {
  if (!entry) return 0;

  if (m.category === 'time') {
    const fmt = m.timeFormat;
    if (fmt === 'minutes' || fmt === 'hours') {
      const value = entry.valueNumber ?? 0;
      return timeNumberToSeconds(value, fmt);
    }
    // parts-based formats
    if (entry.valueParts) {
      return timePartsToSeconds(entry.valueParts, fmt);
    }
    if (entry.valueNumber != null) {
      // If valueNumber is present, assume it is already in seconds.
      return entry.valueNumber;
    }
    return 0;
  }

  if (m.category === 'count') {
    // Use valueCount for count-style measured habits.
    return entry.valueCount ?? 0;
  }

  // Generic measured value
  return entry.valueNumber ?? 0;
}
