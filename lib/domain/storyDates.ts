import { z } from 'zod';

export const STORY_DATE_PRECISIONS = ['day', 'month'] as const;
export const storyDatePrecisionSchema = z.enum(STORY_DATE_PRECISIONS);
export type StoryDatePrecision = z.infer<typeof storyDatePrecisionSchema>;

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/;

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isValidYear(year: number) {
  return Number.isInteger(year) && year >= 1 && year <= 9999;
}

export function isValidStoryDateValue(value: string, precision: StoryDatePrecision) {
  if (precision === 'month') {
    const match = MONTH_KEY_PATTERN.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    return isValidYear(year) && month >= 1 && month <= 12;
  }

  const match = DAY_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return isValidYear(year)
    && month >= 1
    && month <= 12
    && day >= 1
    && day <= daysInMonth(year, month);
}

export const storyDateInputSchema = z.object({
  value: z.string(),
  precision: storyDatePrecisionSchema
}).superRefine((input, ctx) => {
  if (!isValidStoryDateValue(input.value, input.precision)) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: `Invalid ${input.precision} date` });
  }
});

export type StoryDateInput = z.infer<typeof storyDateInputSchema>;

export type StoryDateBoundary = 'start' | 'event' | 'end';

export function storyDateValueFromProjection(dateKey: string, precision: StoryDatePrecision): string {
  if (!isValidStoryDateValue(dateKey, 'day')) throw new Error('Invalid projected Story date');
  if (precision === 'month') return dateKey.slice(0, 7);
  return dateKey;
}

export function storyDateInputFromProjection(
  dateKey: string,
  precision: StoryDatePrecision = 'day'
): StoryDateInput {
  return { value: storyDateValueFromProjection(dateKey, precision), precision };
}

export function projectStoryDate(
  input: StoryDateInput,
  boundary: StoryDateBoundary,
  acceptedCurrentDay?: string
) {
  const parsed = storyDateInputSchema.parse(input);
  let projected = parsed.value;

  if (parsed.precision === 'day') {
    projected = parsed.value;
  } else if (parsed.precision === 'month') {
    const [year, month] = parsed.value.split('-').map(Number);
    projected = boundary === 'end'
      ? `${parsed.value}-${String(daysInMonth(year!, month!)).padStart(2, '0')}`
      : `${parsed.value}-01`;
  }

  if (boundary === 'end' && acceptedCurrentDay && projected > acceptedCurrentDay) {
    const periodStart = parsed.precision === 'month' ? `${parsed.value}-01` : parsed.value;
    if (periodStart <= acceptedCurrentDay) projected = acceptedCurrentDay;
  }

  return projected;
}

export function storyDatePossibleBounds(dateKey: string, precision: StoryDatePrecision) {
  const value = storyDateValueFromProjection(dateKey, precision);
  return {
    earliest: projectStoryDate({ value, precision }, 'start'),
    latest: projectStoryDate({ value, precision }, 'end')
  };
}

export function storyDateInputPossibleBounds(input: StoryDateInput) {
  const parsed = storyDateInputSchema.parse(input);
  return storyDatePossibleBounds(projectStoryDate(parsed, 'start'), parsed.precision);
}

export function isStoryDateInputWhollyAfter(input: StoryDateInput, dateKey: string) {
  return storyDateInputPossibleBounds(input).earliest > dateKey;
}

export function isStoryDateRangeContradictory(start: StoryDateInput, end: StoryDateInput) {
  return storyDateInputPossibleBounds(end).latest < storyDateInputPossibleBounds(start).earliest;
}

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
});
const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'short', year: 'numeric', timeZone: 'UTC'
});
const compactDayFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC'
});
const compactMonthFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'short', timeZone: 'UTC'
});

function normalizeSeptember(label: string) {
  return label.replace(/\bSep\b/, 'Sept');
}

export function formatStoryDate(args: {
  date: string;
  precision?: StoryDatePrecision | null;
}) {
  const precision = args.precision ?? 'day';
  const date = new Date(`${args.date}T00:00:00.000Z`);
  return precision === 'month'
    ? normalizeSeptember(monthFormatter.format(date))
    : normalizeSeptember(dayFormatter.format(date));
}

export function formatStoryDateInput(input: StoryDateInput) {
  return formatStoryDate({
    date: projectStoryDate(input, 'start'),
    precision: input.precision
  });
}

function compactStoryDateParts(input: StoryDateInput) {
  const parsed = storyDateInputSchema.parse(input);
  const date = new Date(`${projectStoryDate(parsed, 'start')}T00:00:00.000Z`);
  const datePart = parsed.precision === 'month'
    ? compactMonthFormatter.format(date)
    : compactDayFormatter.format(date);
  return {
    datePart: normalizeSeptember(datePart),
    year: date.getUTCFullYear(),
    yearLabel: `’${String(date.getUTCFullYear()).slice(-2)}`
  };
}

export function formatStoryDateInputCompact(input: StoryDateInput) {
  const parts = compactStoryDateParts(input);
  return `${parts.datePart} ${parts.yearLabel}`;
}

export function formatStoryDateRangeCompact(start: StoryDateInput, end: StoryDateInput) {
  const startParts = compactStoryDateParts(start);
  const endParts = compactStoryDateParts(end);
  return startParts.year === endParts.year
    ? `${startParts.datePart}–${endParts.datePart} ${endParts.yearLabel}`
    : `${startParts.datePart} ${startParts.yearLabel}–${endParts.datePart} ${endParts.yearLabel}`;
}

export function formatStoryPhaseRange(phase: {
  startDate: string;
  startDatePrecision?: StoryDatePrecision | null;
  endDate: string | null;
  endDatePrecision?: StoryDatePrecision | null;
}) {
  const start = formatStoryDate({
    date: phase.startDate,
    precision: phase.startDatePrecision
  });
  if (!phase.endDate) return `${start}–Present`;
  const end = formatStoryDate({
    date: phase.endDate,
    precision: phase.endDatePrecision
  });
  return `${start}–${end}`;
}

export function isExactStoryAnniversary(args: {
  precision?: StoryDatePrecision | null;
}) {
  return (args.precision ?? 'day') === 'day';
}

export function isStoryPhaseDefinitelyActiveOn(phase: {
  startDate: string;
  startDatePrecision?: StoryDatePrecision | null;
  endDate: string | null;
  endDatePrecision?: StoryDatePrecision | null;
}, dateKey: string) {
  const start = storyDatePossibleBounds(phase.startDate, phase.startDatePrecision ?? 'day');
  if (start.latest > dateKey) return false;
  if (!phase.endDate) return true;
  const end = storyDatePossibleBounds(phase.endDate, phase.endDatePrecision ?? 'day');
  return end.earliest >= dateKey;
}
