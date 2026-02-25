import type { DateKey } from './appData';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function dateKeyToUtcDate(key: DateKey): Date {
  const [yStr = '0', mStr = '1', dStr = '1'] = key.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function utcDateToDateKey(d: Date): DateKey {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}` as DateKey;
}

export function addDaysKey(key: DateKey, days: number): DateKey {
  const base = dateKeyToUtcDate(key);
  return utcDateToDateKey(new Date(base.getTime() + days * MS_PER_DAY));
}

function getMonthLengthUtc(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

/**
 * Add months in UTC while clamping the day-of-month so "Jan 31 + 1 month"
 * becomes "Feb 28/29" instead of rolling into March.
 */
export function addMonthsKeyClamped(key: DateKey, deltaMonths: number): DateKey {
  const base = dateKeyToUtcDate(key);
  const baseYear = base.getUTCFullYear();
  const baseMonth0 = base.getUTCMonth();
  const baseDay = base.getUTCDate();

  const targetMonth0 = baseMonth0 + deltaMonths;
  const anchor = new Date(Date.UTC(baseYear, targetMonth0, 1));
  const y = anchor.getUTCFullYear();
  const m0 = anchor.getUTCMonth();
  const last = getMonthLengthUtc(y, m0);
  const day = Math.min(baseDay, last);
  return utcDateToDateKey(new Date(Date.UTC(y, m0, day)));
}

export function startOfYearKey(year: number): DateKey {
  return `${year}-01-01` as DateKey;
}

export function endOfYearKey(year: number): DateKey {
  return `${year}-12-31` as DateKey;
}

export function yearFromDateKey(key: DateKey): number {
  return Number(key.slice(0, 4));
}
