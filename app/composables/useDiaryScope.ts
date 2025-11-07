import { computed, watch } from 'vue';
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

export function useDiaryScope() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const {
    diaryYear,
    diaryMonth,
    diaryShowMonths,
    setDiaryYear,
    setDiaryMonth,
    setDiaryShowMonths
  } = useUserPreferences();

  const availableYearsState = useState<number[]>('diary.scope.availableYears', () => [diaryYear.value ?? currentYear]);

  const availableYears = computed(() => availableYearsState.value);
  const monthOptions = MONTH_LABELS.map((label, index) => ({
    label,
    value: index + 1
  }));

  const year = computed({
    get: () => diaryYear.value ?? currentYear,
    set: (value: number) => {
      setDiaryYear(value);
    }
  });

  const month = computed({
    get: () => diaryMonth.value ?? currentMonth,
    set: (value: number) => {
      setDiaryMonth(value);
    }
  });

  const showMonths = computed({
    get: () => diaryShowMonths.value ?? false,
    set: (value: boolean) => {
      setDiaryShowMonths(value);
    }
  });

  const setAvailableYears = (years: number[]) => {
    const currentYear = now.getFullYear();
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
      setDiaryYear(currentYear);
    }
  };

  const setYear = (value: number) => {
    const currentYear = now.getFullYear();
    setDiaryYear(value);
  };
  const setMonth = (value: number) => {
    setDiaryMonth(value);
  };
  const setShowMonths = (value: boolean) => { setDiaryShowMonths(value); };
  const toggleShowMonths = () => { setDiaryShowMonths(!showMonths.value); };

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
    setDiaryMonth(nextMonth);
    setDiaryYear(nextYear);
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
      setDiaryYear(currentYear);
      setDiaryMonth(currentMonth);
      return;
    }
    setDiaryMonth(nextMonth);
    setDiaryYear(nextYear);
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
    setYear,
    setMonth,
    setShowMonths,
    toggleShowMonths,
    goPrevMonth,
    goNextMonth,
    setAvailableYears
  };
}
