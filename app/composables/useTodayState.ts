import type { DateKey } from '~~/lib/domain/appData';
import { todayKey as resolveTodayKey } from '~/utils/dates';

type TodayDateParts = {
  year: number;
  month: number;
  day: number;
};

const FALLBACK_DATE: TodayDateParts = {
  year: 1970,
  month: 1,
  day: 1
};

function parseDateKey(value: string): TodayDateParts {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return FALLBACK_DATE;

  const [, year = '1970', month = '01', day = '01'] = match;
  return {
    year: Number.parseInt(year, 10) || FALLBACK_DATE.year,
    month: Number.parseInt(month, 10) || FALLBACK_DATE.month,
    day: Number.parseInt(day, 10) || FALLBACK_DATE.day
  };
}

export function useTodayKeyState() {
  return useState<DateKey>('app.today-key', () => resolveTodayKey());
}

export function useTodayDateParts() {
  const todayKey = useTodayKeyState();
  return computed(() => parseDateKey(todayKey.value));
}

export function useCurrentHourState() {
  return useState<number>('app.current-hour', () => new Date().getHours());
}
