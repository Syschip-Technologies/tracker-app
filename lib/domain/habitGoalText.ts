import type { HabitConfigVersion, MeasurementConfig } from './habits';
import type { TimeParts } from './timeDisplay';
import { formatNumberTrim } from './timeDisplay';

type HabitGoalTooltip = {
  goal: string | null;
};

const normalizeDirection = (direction: unknown): 'at-least' | 'at-most' => {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
};

const goalVerb = (direction: unknown) => (normalizeDirection(direction) === 'at-most' ? 'At most' : 'At least');

const pluralize = (count: number, singular: string, plural = `${singular}s`) => (
  Math.abs(count) === 1 ? singular : plural
);

const formatCadenceNoun = (unit: string, interval: number): string => {
  const safeInterval = Math.max(1, Math.round(Number.isFinite(interval) ? interval : 1));
  const safeUnit = unit === 'week' || unit === 'month' ? unit : 'day';

  if (safeInterval === 1) {
    if (safeUnit === 'day') return 'day';
    if (safeUnit === 'week') return 'week';
    return 'month';
  }

  return `${safeInterval} ${pluralize(safeInterval, safeUnit)}`;
};

export const formatHabitCadencePhrase = (config: HabitConfigVersion | null | undefined): string | null => {
  if (!config) return null;

  const cadence = config.trackingMode === 'boolean'
    ? config.boolean
    : config.measured
      ? { interval: config.measured.cadenceInterval, unit: config.measured.cadenceUnit }
      : null;

  if (!cadence) return null;
  const interval = cadence.interval || 1;
  const preposition = interval === 1 ? 'per' : 'every';
  return `${preposition} ${formatCadenceNoun(cadence.unit, interval)}`;
};

const toInt0 = (value: unknown) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.trunc(number));
};

const partsToSeconds = (parts: TimeParts | null | undefined, format?: string | null) => {
  if (!parts) return 0;
  const fmt = String(format || '').toLowerCase();
  if (fmt === 'mm:ss') return toInt0(parts.mm) * 60 + toInt0(parts.ss);
  if (fmt === 'hh:mm') return toInt0(parts.hh) * 3600 + toInt0(parts.mm) * 60;
  return toInt0(parts.hh) * 3600 + toInt0(parts.mm) * 60 + toInt0(parts.ss);
};

const formatDurationSecondsLong = (seconds: number, format?: string | null): string => {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const fmt = String(format || '').toLowerCase();

  if (fmt === 'mm:ss') {
    const minutes = Math.floor(total / 60);
    const remainingSeconds = total % 60;
    const segments: string[] = [];
    if (minutes > 0) segments.push(`${minutes} ${pluralize(minutes, 'minute')}`);
    if (remainingSeconds > 0 || segments.length === 0) {
      segments.push(`${remainingSeconds} ${pluralize(remainingSeconds, 'second')}`);
    }
    return segments.join(' ');
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total - hours * 3600) / 60);
  const remainingSeconds = total - hours * 3600 - minutes * 60;
  const includeSeconds = fmt === 'hh:mm:ss' || (hours === 0 && minutes === 0);
  const segments: string[] = [];

  if (hours > 0) segments.push(`${hours} ${pluralize(hours, 'hour')}`);
  if (minutes > 0) segments.push(`${minutes} ${pluralize(minutes, 'minute')}`);
  if (includeSeconds && remainingSeconds > 0) {
    segments.push(`${remainingSeconds} ${pluralize(remainingSeconds, 'second')}`);
  }

  if (segments.length) return segments.join(' ');
  return fmt === 'hh:mm' ? '0 minutes' : '0 seconds';
};

const unitAliases: Record<string, { singular: string; plural: string }> = {
  min: { singular: 'minute', plural: 'minutes' },
  mins: { singular: 'minute', plural: 'minutes' },
  minute: { singular: 'minute', plural: 'minutes' },
  minutes: { singular: 'minute', plural: 'minutes' },
  hr: { singular: 'hour', plural: 'hours' },
  hrs: { singular: 'hour', plural: 'hours' },
  hour: { singular: 'hour', plural: 'hours' },
  hours: { singular: 'hour', plural: 'hours' },
  time: { singular: 'time', plural: 'times' },
  times: { singular: 'time', plural: 'times' },
  rep: { singular: 'rep', plural: 'reps' },
  reps: { singular: 'rep', plural: 'reps' },
  page: { singular: 'page', plural: 'pages' },
  pages: { singular: 'page', plural: 'pages' },
  serving: { singular: 'serving', plural: 'servings' },
  servings: { singular: 'serving', plural: 'servings' }
};

const formatQuantity = (value: number, unit?: string | null, maxDecimals = 2): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const number = formatNumberTrim(safeValue, maxDecimals);
  const rawUnit = String(unit || '').trim();
  if (!rawUnit) return number;

  const alias = unitAliases[rawUnit.toLowerCase()];
  if (alias) {
    const word = Math.abs(safeValue) === 1 ? alias.singular : alias.plural;
    return `${number} ${word}`;
  }

  return `${number} ${rawUnit}`;
};

const formatCountQuantity = (
  value: number,
  singular?: string | null,
  plural?: string | null,
  fallbackUnit?: string | null
): string => {
  const unit = Math.abs(value) === 1
    ? (singular || plural || fallbackUnit)
    : (plural || singular || fallbackUnit);
  return formatQuantity(value, unit);
};

const formatMeasuredGoalValue = (measured: MeasurementConfig): string | null => {
  if (measured.category === 'time') {
    const fmt = String(measured.timeFormat || '').toLowerCase();
    if (fmt === 'minutes') {
      return measured.goalValue == null ? null : formatQuantity(measured.goalValue, 'minutes');
    }
    if (fmt === 'hours') {
      return measured.goalValue == null ? null : formatQuantity(measured.goalValue, 'hours');
    }
    if (measured.goalParts) {
      return formatDurationSecondsLong(partsToSeconds(measured.goalParts, measured.timeFormat), measured.timeFormat);
    }
    return null;
  }

  if (measured.category === 'count') {
    const count = measured.everyCount ?? measured.goalValue;
    if (count == null) return null;
    return formatCountQuantity(count, measured.countLabelSingular, measured.countLabelPlural, measured.unit || 'times');
  }

  if (measured.goalValue == null) return null;
  return formatQuantity(measured.goalValue, measured.goalUnit || measured.unit || undefined);
};

export const formatHabitGoalTooltip = (config: HabitConfigVersion | null | undefined): HabitGoalTooltip => {
  if (!config) return { goal: null };

  const cadence = formatHabitCadencePhrase(config);
  const verb = goalVerb(config.direction);
  let target: string | null = null;

  if (config.trackingMode === 'boolean' && config.boolean) {
    const count = config.boolean.count || 1;
    const isDailyBinaryAvoid = normalizeDirection(config.direction) === 'at-most'
      && Boolean(config.boolean.oncePerDay)
      && count === 1
      && (config.boolean.interval || 1) === 1
      && config.boolean.unit === 'day';
    if (isDailyBinaryAvoid) return { goal: 'Goal: Avoid each day' };
    target = config.boolean.oncePerDay && count === 1
      ? 'once'
      : formatQuantity(count, 'times');
  } else if (config.trackingMode === 'measured' && config.measured) {
    target = formatMeasuredGoalValue(config.measured);
  }

  if (!target && !cadence) return { goal: null };
  if (!target) return { goal: `Goal: ${cadence}` };

  return {
    goal: `Goal: ${verb} ${target}${cadence ? ` ${cadence}` : ''}`
  };
};
