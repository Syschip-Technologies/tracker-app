import { computed } from 'vue';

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
  const state = useState('diary.scope.state', () => ({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    showMonths: false
  }));

  const availableYearsState = useState<number[]>('diary.scope.availableYears', () => [state.value.year]);

  const availableYears = computed(() => availableYearsState.value);
  const monthOptions = MONTH_LABELS.map((label, index) => ({
    label,
    value: index + 1
  }));

  const year = computed({
    get: () => state.value.year,
    set: (value: number) => {
      state.value.year = value;
    }
  });

  const month = computed({
    get: () => state.value.month,
    set: (value: number) => {
      state.value.month = value;
    }
  });

  const showMonths = computed({
    get: () => state.value.showMonths,
    set: (value: boolean) => {
      state.value.showMonths = value;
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
    if (!merged.includes(state.value.year)) {
      state.value.year = currentYear;
    }
    // Clamp month if selecting current year
    if (state.value.year === currentYear && state.value.month > (now.getMonth() + 1)) {
      state.value.month = now.getMonth() + 1;
    }
  };

  const setYear = (value: number) => {
    const currentYear = now.getFullYear();
    state.value.year = Math.min(value, currentYear);
    // Prevent future month when current year is selected
    if (state.value.year === currentYear && state.value.month > (now.getMonth() + 1)) {
      state.value.month = now.getMonth() + 1;
    }
  };
  const setMonth = (value: number) => {
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    let next = value;
    if (state.value.year === currentYear) {
      next = Math.min(value, currentMonth);
    }
    state.value.month = Math.max(1, Math.min(12, next));
  };
  const setShowMonths = (value: boolean) => { state.value.showMonths = value; };
  const toggleShowMonths = () => { state.value.showMonths = !state.value.showMonths; };

  const goPrevMonth = () => {
    let nextMonth = state.value.month - 1;
    let nextYear = state.value.year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    state.value.month = nextMonth;
    state.value.year = nextYear;
    if (!availableYearsState.value.includes(nextYear)) {
      setAvailableYears([...availableYearsState.value, nextYear]);
    }
  };

  const goNextMonth = () => {
    let nextMonth = state.value.month + 1;
    let nextYear = state.value.year;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    // Do not allow selection beyond current month/year
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    if (nextYear > currentYear || (nextYear === currentYear && nextMonth > currentMonth)) {
      state.value.year = currentYear;
      state.value.month = currentMonth;
      return;
    }
    state.value.month = nextMonth;
    state.value.year = nextYear;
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
