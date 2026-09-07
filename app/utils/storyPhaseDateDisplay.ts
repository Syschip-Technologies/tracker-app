import { formatStoryPhaseRange, isExactStoryAnniversary, type StoryDatePrecision } from '~~/lib/domain/storyDates';

const monthFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
  timeZone: 'UTC'
});

const dayMonthFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC'
});

type DateParts = {
  year: number;
  monthIndex: number;
  day: number;
  monthLabel: string;
};

const parseDateKey = (dateKey: string): DateParts => {
  const parsed = new Date(`${dateKey}T00:00:00.000Z`);
  const month = monthFormatter.format(parsed);
  return {
    year: parsed.getUTCFullYear(),
    monthIndex: parsed.getUTCMonth(),
    day: parsed.getUTCDate(),
    monthLabel: month === 'Sep' ? 'Sept' : month
  };
};

const monthYearLabel = (dateKey: string) => {
  const parts = parseDateKey(dateKey);
  return `${parts.monthLabel} ${parts.year}`;
};

const dayMonthLabel = (dateKey: string) => dayMonthFormatter.format(new Date(`${dateKey}T00:00:00.000Z`));

type PhaseDateMetadata = {
  startDatePrecision?: StoryDatePrecision | null;
  startDateApproximate?: boolean | null;
  endDatePrecision?: StoryDatePrecision | null;
  endDateApproximate?: boolean | null;
};

export const formatStoryResurfacingRangeLabel = (startDate: string, endDate: string | null, metadata: PhaseDateMetadata = {}) => {
  if (!isExactStoryAnniversary({ precision: metadata.startDatePrecision, approximate: metadata.startDateApproximate })
    || (endDate && !isExactStoryAnniversary({ precision: metadata.endDatePrecision, approximate: metadata.endDateApproximate }))) {
    return formatStoryPhaseRange({ startDate, endDate, ...metadata });
  }
  const start = parseDateKey(startDate);
  if (!endDate) return `${dayMonthLabel(startDate)} ${start.year} - Present`;

  const end = parseDateKey(endDate);
  return start.year === end.year
    ? `${dayMonthLabel(startDate)} - ${dayMonthLabel(endDate)} ${end.year}`
    : `${dayMonthLabel(startDate)} ${start.year} - ${dayMonthLabel(endDate)} ${end.year}`;
};

export const formatStoryPhaseRangeLabel = (startDate: string, endDate: string | null, metadata: PhaseDateMetadata = {}) => {
  if (!isExactStoryAnniversary({ precision: metadata.startDatePrecision, approximate: metadata.startDateApproximate })
    || (endDate && !isExactStoryAnniversary({ precision: metadata.endDatePrecision, approximate: metadata.endDateApproximate }))) {
    return formatStoryPhaseRange({ startDate, endDate, ...metadata });
  }
  if (!endDate) return `${monthYearLabel(startDate)} - Present`;

  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);

  if (start.year === end.year) {
    return start.monthIndex === end.monthIndex
      ? `${start.monthLabel} ${start.year}`
      : `${start.monthLabel} - ${end.monthLabel} ${end.year}`;
  }

  return `${start.monthLabel} ${start.year} - ${end.monthLabel} ${end.year}`;
};

export const formatStoryPhaseDurationLabel = (startDate: string, effectiveEndDate: string) => {
  const start = parseDateKey(startDate);
  const end = parseDateKey(effectiveEndDate);
  let totalMonths = (end.year - start.year) * 12 + (end.monthIndex - start.monthIndex);

  if (end.day < start.day) totalMonths -= 1;
  totalMonths = Math.max(0, totalMonths);

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const parts: string[] = [];

  if (years > 0) parts.push(`${years}Y`);
  if (months > 0) parts.push(`${months}M`);
  return parts.length ? parts.join(' ') : '<1M';
};

export const formatStoryPhaseDurationLongLabel = (startDate: string, effectiveEndDate: string) => {
  const start = parseDateKey(startDate);
  const end = parseDateKey(effectiveEndDate);
  let totalMonths = (end.year - start.year) * 12 + (end.monthIndex - start.monthIndex);

  if (end.day < start.day) totalMonths -= 1;
  totalMonths = Math.max(0, totalMonths);

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const parts: string[] = [];

  if (years > 0) parts.push(`${years} year${years === 1 ? '' : 's'}`);
  if (months > 0) parts.push(`${months} month${months === 1 ? '' : 's'}`);
  return parts.length ? parts.join(', ') : 'Less than 1 month';
};

export const formatStoryPhaseDateSummary = (
  phase: { startDate: string; endDate: string | null } & PhaseDateMetadata,
  todayDate: string
) => {
  const range = formatStoryPhaseRangeLabel(phase.startDate, phase.endDate, phase);
  const durationIsExact = isExactStoryAnniversary({ precision: phase.startDatePrecision, approximate: phase.startDateApproximate })
    && (!phase.endDate || isExactStoryAnniversary({ precision: phase.endDatePrecision, approximate: phase.endDateApproximate }));
  if (!durationIsExact) return range;
  const endDate = phase.endDate ?? todayDate;
  return `${range} | ${formatStoryPhaseDurationLabel(phase.startDate, endDate)}`;
};
