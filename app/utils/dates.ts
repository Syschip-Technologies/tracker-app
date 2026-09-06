import type { DateKey } from '../../lib/domain/appData';

export const MIN_YEAR = 2025;
export const MIN_DATE_KEY: DateKey = '2025-09-01';

export function currentYear(): number {
  return new Date().getFullYear();
}

export function todayKey(): DateKey {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function monthLabel(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleString(undefined, {
    month: 'long'
  });
}

export function getMonthLength(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function formatShortYearSuffix(year: number): string {
  return `’${String(year).slice(-2)}`;
}

function parseUtcDateKey(dateKey: string): Date | null {
  const [year, month, day] = dateKey.split('-').map(value => Number.parseInt(value, 10));
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatCalendarDateLabel(
  dateKey: string,
  options: {
    month?: 'long' | 'short'
    currentDateKey?: string
  } = {}
): string {
  const date = parseUtcDateKey(dateKey);
  if (!date) return dateKey;

  const base = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: options.month ?? 'long',
    timeZone: 'UTC'
  }).format(date);

  const currentYear = options.currentDateKey
    ? Number.parseInt(options.currentDateKey.slice(0, 4), 10)
    : new Date().getFullYear();
  if (date.getUTCFullYear() === currentYear) return base;

  return `${base} ${formatShortYearSuffix(date.getUTCFullYear())}`;
}

export function getMonthDays(year: number, month: number): DateKey[] {
  const len = getMonthLength(year, month);
  const arr: DateKey[] = [];
  for (let d = 1; d <= len; d++) {
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}` as DateKey;
    arr.push(dateKey);
  }
  return arr;
}

export function getYearMonths(year: number): Array<{ month: number; label: string; days: DateKey[] }> {
  const out: Array<{ month: number; label: string; days: DateKey[] }> = [];
  for (let m = 1; m <= 12; m++) {
    out.push({ month: m, label: monthLabel(year, m), days: getMonthDays(year, m) });
  }
  return out;
}

export function getRecentMonths(count: number = 4): Array<{ month: number; year: number; label: string; days: DateKey[] }> {
  // Start from current month and go backwards
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1; // 1-indexed
  
  const months: Array<{ month: number; year: number; label: string; days: DateKey[] }> = [];
  
  for (let i = 0; i < count; i++) {
    let targetMonth = currentMonth - i;
    let targetYear = currentYear;
    
    // Handle year boundary
    while (targetMonth < 1) {
      targetMonth += 12;
      targetYear -= 1;
    }
    
    // Don't go before MIN_YEAR or before September 2025
    if (targetYear < MIN_YEAR || (targetYear === MIN_YEAR && targetMonth < 9)) continue;
    
    const label = monthLabel(targetYear, targetMonth);
    const days = getMonthDays(targetYear, targetMonth);
    
    months.push({ month: targetMonth, year: targetYear, label, days });
  }
  
  return months;
}