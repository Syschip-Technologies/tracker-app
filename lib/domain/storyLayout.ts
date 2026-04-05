export const WEEKS_PER_YEAR_MAX = 53 as const;

export type IsoWeekInfo = { week: number; year: number };

export function parseDateKeyToUTC(dateKey: string) {
  const [y = '1970', m = '1', d = '1'] = dateKey.split('-');
  return new Date(Date.UTC(Number.parseInt(y, 10), Number.parseInt(m, 10) - 1, Number.parseInt(d, 10)));
}

export function utcDateToDateKey(date: Date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysUTC(date: Date, days: number) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function startOfIsoWeekUTC(date: Date) {
  const day = date.getUTCDay() || 7; // Mon=1..Sun=7
  return addDaysUTC(date, 1 - day);
}

export function getIsoWeekInfoUTC(dateKey: string): IsoWeekInfo {
  const date = parseDateKeyToUTC(dateKey);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: date.getUTCFullYear() };
}

export function weeksInIsoYear(isoYear: number): 52 | 53 {
  // ISO week-year has 53 weeks iff Dec 28 is in week 53.
  const week = getIsoWeekInfoUTC(`${isoYear}-12-28`).week;
  return week === 53 ? 53 : 52;
}

export function weekStartUTC(isoYear: number, week: number) {
  // Monday of ISO week 1 is the Monday of the week containing Jan 4.
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const week1Mon = startOfIsoWeekUTC(jan4);
  return addDaysUTC(week1Mon, (week - 1) * 7);
}

export function weekEndUTC(isoYear: number, week: number) {
  return addDaysUTC(weekStartUTC(isoYear, week), 6);
}

export function clampWeekForYear(isoYear: number, week: number) {
  const max = weeksInIsoYear(isoYear);
  return Math.min(Math.max(1, week), max);
}

export function isFutureWeek(isoYear: number, week: number) {
  const start = weekStartUTC(isoYear, week);
  const today = new Date().toISOString().slice(0, 10);
  return utcDateToDateKey(start) > today;
}

