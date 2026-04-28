import { computed, watch } from 'vue';
import { useTodayDateParts } from '~/composables/useTodayState';
import { useUserPreferences } from './useUserPreferences';

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const;

export function useJournalScope() {
  const today = useTodayDateParts();
  const currentYear = today.value.year;
  const currentMonth = today.value.month;

  const {
    journalYear,
    journalMonth,
    journalShowMonths,
    setJournalYear,
    setJournalMonth,
    setJournalShowMonths
  } = useUserPreferences();

  const availableYearsState = useState<number[]>('journal.scope.availableYears', () => [journalYear.value ?? currentYear]);
  const contentLoadingState = useState<boolean>('journal.scope.contentLoading', () => true);

  const availableYears = computed(() => availableYearsState.value);
  const contentLoading = computed(() => contentLoadingState.value);
  const monthOptions = MONTH_LABELS.map((label, index) => ({
    label,
    value: index + 1
  }));

  const year = computed({
    get: () => journalYear.value ?? currentYear,
    set: (value: number) => {
      setJournalYear(value);
    }
  });

  const month = computed({
    get: () => journalMonth.value ?? currentMonth,
    set: (value: number) => {
      setJournalMonth(value);
    }
  });

  const showMonths = computed({
    get: () => journalShowMonths.value ?? true,
    set: (value: boolean) => {
      setJournalShowMonths(value);
    }
  });

  const setAvailableYears = (years: number[]) => {
    // Provided range based on user data
    const provided = Array.from(new Set(years.filter((y) => y <= currentYear)));
    const earliestProvided = provided.length > 0 ? Math.min(...provided) : currentYear;
    // Ensure at least last 5 years are available
    const lastFiveStart = currentYear - 4;
    const start = Math.min(earliestProvided, lastFiveStart);
    const computed: number[] = [];
    for (let y = start; y <= currentYear; y++) computed.push(y);
    const merged = Array.from(new Set([...provided, ...computed])).sort((a, b) => a - b);

    availableYearsState.value = merged;
    if (!merged.includes(year.value)) {
      setJournalYear(currentYear);
    }
  };

  const setYear = (value: number) => {
    setJournalYear(value);
  };
  const setMonth = (value: number) => {
    setJournalMonth(value);
  };
  const setShowMonths = (value: boolean) => { setJournalShowMonths(value); };
  const toggleShowMonths = () => { setJournalShowMonths(!showMonths.value); };
  const setContentLoading = (value: boolean) => { contentLoadingState.value = value; };

  watch(year, (value) => {
    if (!availableYearsState.value.includes(value)) {
      setAvailableYears([...availableYearsState.value, value]);
    }
  }, { immediate: true });

  const goPrevMonth = () => {
    let nextMonth = month.value - 1;
    let nextYear = year.value;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    // Important: set year first when crossing a year boundary.
    // Otherwise `setJournalMonth(12)` while still on the current year (e.g. Jan)
    // can be clamped down to the current month, producing an incorrect result.
    if (nextYear !== year.value) {
      setJournalYear(nextYear);
      setJournalMonth(nextMonth);
    } else {
      setJournalMonth(nextMonth);
    }
    if (!availableYearsState.value.includes(nextYear)) {
      setAvailableYears([...availableYearsState.value, nextYear]);
    }
  };

  const goNextMonth = () => {
    let nextMonth = month.value + 1;
    let nextYear = year.value;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    // Do not allow selection beyond current month/year
    if (nextYear > currentYear || (nextYear === currentYear && nextMonth > currentMonth)) {
      setJournalYear(currentYear);
      setJournalMonth(currentMonth);
      return;
    }
    if (nextYear !== year.value) {
      setJournalYear(nextYear);
      setJournalMonth(nextMonth);
    } else {
      setJournalMonth(nextMonth);
    }
    if (!availableYearsState.value.includes(nextYear)) {
      setAvailableYears([...availableYearsState.value, nextYear]);
    }
  };

  return {
    year,
    month,
    showMonths,
    monthOptions,
    availableYears,
    contentLoading,
    setYear,
    setMonth,
    setShowMonths,
    toggleShowMonths,
    goPrevMonth,
    goNextMonth,
    setAvailableYears,
    setContentLoading
  };
}
