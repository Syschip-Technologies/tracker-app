import type { WeekStartsOn } from './userPreferences';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseDateKeyUTC(dateKey: string): Date {
  const [yearStr = '1970', monthStr = '1', dayStr = '1'] = dateKey.split('-');
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);
  return new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1));
}

function formatDateKeyUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeWeekStartsOn(value: unknown): WeekStartsOn {
  return Number(value) === 0 ? 0 : 1;
}

export function weekdayIndexUTC(dateKey: string, weekStartsOn: unknown): number {
  const start = normalizeWeekStartsOn(weekStartsOn);
  const day = parseDateKeyUTC(dateKey).getUTCDay(); // 0..6 (Sun..Sat)
  return (day - start + 7) % 7;
}

export function startOfWeekDateUTC(date: Date, weekStartsOn: unknown): Date {
  const start = normalizeWeekStartsOn(weekStartsOn);
  const day = date.getUTCDay(); // 0..6
  const diff = (day - start + 7) % 7;
  return new Date(date.getTime() - diff * MS_PER_DAY);
}

export function startOfWeekKeyUTC(dateKey: string, weekStartsOn: unknown): string {
  const date = parseDateKeyUTC(dateKey);
  const start = startOfWeekDateUTC(date, weekStartsOn);
  return formatDateKeyUTC(start);
}

export function addDaysKeyUTC(dateKey: string, days: number): string {
  const date = parseDateKeyUTC(dateKey);
  return formatDateKeyUTC(new Date(date.getTime() + days * MS_PER_DAY));
}

export function endOfWeekKeyUTC(dateKey: string, weekStartsOn: unknown): string {
  const start = startOfWeekKeyUTC(dateKey, weekStartsOn);
  return addDaysKeyUTC(start, 6);
}

export function isWeekStartKeyUTC(dateKey: string, weekStartsOn: unknown): boolean {
  return weekdayIndexUTC(dateKey, weekStartsOn) === 0;
}

export function orderWeekdayLabels<T>(labelsSunFirst: readonly [T, T, T, T, T, T, T], weekStartsOn: unknown): T[] {
  const start = normalizeWeekStartsOn(weekStartsOn);
  if (start === 0) return [...labelsSunFirst];
  return [...labelsSunFirst.slice(1), labelsSunFirst[0]];
}

function getISOWeekInfoFromDateUTC(date: Date): { week: number; year: number } {
  const isoDate = new Date(date.getTime());
  const day = isoDate.getUTCDay() || 7;
  isoDate.setUTCDate(isoDate.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(isoDate.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((isoDate.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
  return { week, year: isoDate.getUTCFullYear() };
}

function getFirstWeekStartOfYearUTC(year: number, weekStartsOn: WeekStartsOn): Date {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const jan1Day = jan1.getUTCDay();
  const offset = (weekStartsOn - jan1Day + 7) % 7;
  return new Date(Date.UTC(year, 0, 1 + offset));
}

export function getWeekInfoUTC(dateKey: string, weekStartsOn: unknown): { week: number; year: number } {
  const start = normalizeWeekStartsOn(weekStartsOn);
  const weekStart = parseDateKeyUTC(startOfWeekKeyUTC(dateKey, start));

  if (start === 1) {
    return getISOWeekInfoFromDateUTC(weekStart);
  }

  // For Sunday-start calendars, make the visible Sunday the anchor:
  // week-year follows the row's Sunday start date and week 1 begins at the
  // first Sunday inside that year. This matches the rendered grid.
  const weekYear = weekStart.getUTCFullYear();
  const firstWeekStart = getFirstWeekStartOfYearUTC(weekYear, start);
  const diffDays = Math.floor((weekStart.getTime() - firstWeekStart.getTime()) / MS_PER_DAY);
  const week = Math.floor(diffDays / 7) + 1;
  return { week, year: weekYear };
}
