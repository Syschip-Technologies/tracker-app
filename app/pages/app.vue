<script setup lang="ts">
// Components are auto-imported via Nuxt components configuration (moved to /app)

// Client-only rendering for diary to avoid SSR width issues
// Use auth middleware and default layout to show email verification banner
definePageMeta({ 
  middleware: 'auth',
  ssr: false 
});

const { tab } = useViewTab();
const route = useRoute();
const showChild = computed(() => import.meta.client ? (route.path.startsWith('/app/') && route.path !== '/app') : false);
const { setStatus } = useSaveStatus();
const {
  mode,
  showMonthFlowWeekSeparator,
  diaryLayout,
  expandMonthsWithData
} = useUserPreferences();
const isMonthFlowLayout = computed(() => diaryLayout.value === 'month-flow');
const isCalendarLayout = computed(() => diaryLayout.value === 'calendar');
const isWeekFlowLayout = computed(() => diaryLayout.value === 'week-flow');
const { data, loading, dataReady, loadData, getDay, upsertDay } = useDiaryData();

const today = todayKey();
const selectedEntry = ref<string | null>(null);
const modalOpen = ref(false);
const pendingGoToDay = ref<string | null>(null);

// Accordion expansion state keyed by YYYY-MM
const expandedMonths = ref<Set<string>>(new Set());
const monthMetadata = ref<Map<string, MonthSummary>>(new Map());
const manualMonthOverrides = ref<Map<string, boolean>>(new Map());

const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2,'0')}`;
const isMonthExpanded = (y: number, m: number) => expandedMonths.value.has(monthKey(y, m));
const defaultExpansionForMonth = (month: MonthSummary) => {
  if (month.year === todayYear && month.month === todayMonth) {
    return true;
  }
  if (month.isEmpty) {
    return false;
  }
  return expandMonthsWithData.value;
};
const applyExpansionState = () => {
  const map = monthMetadata.value;
  const overrides = manualMonthOverrides.value;
  const final = new Set<string>();

  map.forEach((month, key) => {
    const override = overrides.get(key);
    const defaultExpanded = defaultExpansionForMonth(month);
    const shouldExpand = override !== undefined ? override : defaultExpanded;
    if (shouldExpand) {
      final.add(key);
    }
  });

  expandedMonths.value = final;
};
const toggleMonth = (y: number, m: number) => {
  const key = monthKey(y, m);
  const meta = monthMetadata.value.get(key);
  if (!meta) {
    return;
  }

  const currentState = expandedMonths.value.has(key);
  const nextState = !currentState;
  const defaultState = defaultExpansionForMonth(meta);

  const overrides = new Map(manualMonthOverrides.value);
  if (nextState === defaultState) {
    overrides.delete(key);
  } else {
    overrides.set(key, nextState);
  }
  manualMonthOverrides.value = overrides;
  applyExpansionState();
};

const handleCardClick = (dateKey: string) => {
  selectedEntry.value = dateKey;
  modalOpen.value = true;
};

const openDayFromSidebar = (dateKey: string) => {
  const normalized = dateKey.trim();
  if (!normalized) {
    return;
  }

  if (!dataReady.value) {
    pendingGoToDay.value = normalized;
    return;
  }

  handleCardClick(normalized);
};

const handleGoToDayEvent = (event: Event) => {
  const detail = (event as CustomEvent<string>).detail;
  if (typeof detail === 'string') {
    openDayFromSidebar(detail);
  }
};

const [todayYearStr = '0', todayMonthStr = '0'] = today.split('-');
const todayYear = Number.parseInt(todayYearStr, 10);
const todayMonth = Number.parseInt(todayMonthStr, 10);

type MonthSummary = {
  month: number;
  year: number;
  label: string;
  days: string[];
  visibleDays: string[];
  counts: { green: number; yellow: number; red: number };
  isEmpty: boolean;
};

const months = computed<MonthSummary[]>(() => {
  // Build a list of year-month pairs to render based on entries
  const hasEntries = data.value.days.length > 0;
  const sorted = [...(data.value.days || [])].sort((a, b) => a.date.localeCompare(b.date));
  const earliest = sorted[0]?.date || null;
  const earliestY = earliest ? Number(earliest.split('-')[0]) : null;
  const earliestM = earliest ? Number(earliest.split('-')[1]) : null;

  const buildRange = (y1: number, m1: number, y2: number, m2: number) => {
    const out: Array<{ year: number; month: number }> = [];
    let y = y1, m = m1;
    while (y < y2 || (y === y2 && m <= m2)) {
      out.push({ year: y, month: m });
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
    return out;
  };

  let ymList: Array<{ year: number; month: number }> = [];
  if (!hasEntries) {
    const prevM = todayMonth === 1 ? 12 : todayMonth - 1;
    const prevY = todayMonth === 1 ? todayYear - 1 : todayYear;
    ymList = [ { year: prevY, month: prevM }, { year: todayYear, month: todayMonth } ];
  } else if (earliestY === todayYear && earliestM === todayMonth) {
    const prevM = todayMonth === 1 ? 12 : todayMonth - 1;
    const prevY = todayMonth === 1 ? todayYear - 1 : todayYear;
    ymList = [ { year: prevY, month: prevM }, { year: todayYear, month: todayMonth } ];
  } else {
    ymList = buildRange(earliestY!, earliestM!, todayYear, todayMonth);
  }

  const asc = ymList.map(({ year, month }) => {
    const days = getMonthDays(year, month);
    const filteredDays = days.filter(dateKey => {
      const entry = getDay(dateKey);
      const hasText = (entry?.text ?? '').trim().length > 0;
      const isToday = dateKey === today;
      const isPast = dateKey < today;
      return hasText || isToday || isPast;
    });

    const visibleDays = filteredDays.length > 0
      ? filteredDays
      : days.filter(dateKey => dateKey <= today);

    // Compute color counters (ignore 'neutral')
    const entriesThisMonth = days
      .map(dk => getDay(dk))
      .filter((entry): entry is NonNullable<typeof entry> => !!entry);

    const hasEntries = entriesThisMonth.some(entry => {
      const text = (entry.text ?? '').trim();
      const diary = (entry.diaryEntry ?? '').trim();
      return text.length > 0
        || diary.length > 0
        || entry.completedHabits.length > 0
        || entry.color !== 'neutral';
    });

    const counts = entriesThisMonth.reduce((acc, e) => {
      if (e.color === 'green') acc.green++;
      else if (e.color === 'yellow') acc.yellow++;
      else if (e.color === 'red') acc.red++;
      return acc;
    }, { green: 0, yellow: 0, red: 0 });
    const isEmpty = !hasEntries;

    return { month, year, label: monthLabel(year, month), days, visibleDays, counts, isEmpty };
  });

  return asc;
});

watch(
  months,
  (list) => {
    const nextMap = new Map<string, MonthSummary>();
    for (const month of list) {
      nextMap.set(monthKey(month.year, month.month), month);
    }
    monthMetadata.value = nextMap;

    const overrides = new Map(manualMonthOverrides.value);
    overrides.forEach((_value, key) => {
      const meta = nextMap.get(key);
      if (!meta) {
        overrides.delete(key);
        return;
      }
      if (meta.isEmpty) {
        overrides.delete(key);
      }
    });
    manualMonthOverrides.value = overrides;

    applyExpansionState();
  },
  { deep: true }
);

watch(expandMonthsWithData, () => {
  const overrides = new Map(manualMonthOverrides.value);
  overrides.forEach((value, key) => {
    const meta = monthMetadata.value.get(key);
    if (!meta) {
      overrides.delete(key);
      return;
    }
    const defaultState = defaultExpansionForMonth(meta);
    if (value === defaultState) {
      overrides.delete(key);
    }
  });
  manualMonthOverrides.value = overrides;
  applyExpansionState();
});

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const parseDateKeyToUTC = (dateKey: string) => {
  const [y = '1970', m = '1', d = '1'] = dateKey.split('-');
  return new Date(Date.UTC(Number.parseInt(y, 10), Number.parseInt(m, 10) - 1, Number.parseInt(d, 10)));
};

const getWeekdayIndex = (dateKey: string) => {
  const date = parseDateKeyToUTC(dateKey);
  const day = date.getUTCDay();
  // Convert to ISO weekday index (Mon = 0, Sun = 6)
  return (day + 6) % 7;
};

const getISOWeekInfo = (dateKey: string) => {
  const date = parseDateKeyToUTC(dateKey);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekYear = date.getUTCFullYear();
  return { week, year: weekYear };
};

type WeekMeta = {
  id: string;
  weekNumber: number;
  weekYear: number;
  slots: (string | null)[];
  days: string[];
  direction: 'ltr' | 'rtl';
};

const weeksByMonth = computed(() => {
  const originMap = new Map<string, number>();

  return months.value.map((month, monthIndex) => {
    const weekList: WeekMeta[] = [];
    const weekMap = new Map<string, WeekMeta>();

    for (const dateKey of month.visibleDays) {
      const { week, year } = getISOWeekInfo(dateKey);
      const id = `${year}-W${week}`;

      if (!originMap.has(id)) {
        originMap.set(id, monthIndex);
      }

      let weekMeta = weekMap.get(id);
      if (!weekMeta) {
        weekMeta = {
          id,
          weekNumber: week,
          weekYear: year,
          slots: Array.from({ length: 7 }, () => null),
          days: [],
          direction: 'ltr'
        };
        weekMap.set(id, weekMeta);
        weekList.push(weekMeta);
      }

      const weekdayIdx = getWeekdayIndex(dateKey);
      weekMeta.slots[weekdayIdx] = dateKey;
      weekMeta.days.push(dateKey);
    }

    weekList.forEach((weekMeta) => {
      weekMeta.days.sort((a, b) => getWeekdayIndex(a) - getWeekdayIndex(b));
      const hasMonday = weekMeta.slots[0] !== null;
      const hasSunday = weekMeta.slots[6] !== null;
      weekMeta.direction = !hasMonday && hasSunday ? 'rtl' : 'ltr';
    });

    return {
      ...month,
      weeks: weekList.filter(week => week.slots.some(Boolean))
    };
  });
});

// Load data on mount
onMounted(async () => {
  if (import.meta.client) {
    window.addEventListener('diary:go-to-day', handleGoToDayEvent as EventListener);
  }

  await loadData();
  
  // Scroll to bottom (current month) if mode is 'recent'
  if (mode.value === 'recent') {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('diary:go-to-day', handleGoToDayEvent as EventListener);
  }
});

// Watch for layout changes and scroll to bottom if mode is 'recent'
watch(diaryLayout, async () => {
  if (mode.value === 'recent') {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

watch(dataReady, (ready) => {
  if (ready && pendingGoToDay.value) {
    handleCardClick(pendingGoToDay.value);
    pendingGoToDay.value = null;
  }
});

// Save status simulation
watch(tab, () => {
  setStatus('Saving…');
  setTimeout(() => setStatus('Saved'), 400);
});

const handleModalClose = () => {
  modalOpen.value = false;
  selectedEntry.value = null;
};

const handleModalSave = async (patch: any) => {
  if (selectedEntry.value) {
    setStatus('Saving…');
    try {
      await upsertDay(selectedEntry.value, patch);
      setStatus('Saved');
    } catch (err) {
      setStatus('Error saving');
      console.error('Failed to save:', err);
    }
  }
};

const activeTab = computed(() => tab.value);
</script>

<template>
  <section v-if="activeTab === 'diary'" class="-mt-6 pb-6 sm:-mt-8">
    <ClientOnly>
      <div v-if="!dataReady" class="flex items-center justify-center py-12">
        <p class="text-muted">Loading diary…</p>
      </div>
      <div v-else class="-mx-3 sm:-mx-8 lg:-mx-12">
        <!-- Render child views under /app/* with KeepAlive -->
        <KeepAlive>
          <NuxtPage v-if="showChild" />
        </KeepAlive>
        <template v-if="!showChild">
        <!-- Month Flow Layout -->
        <div v-if="isMonthFlowLayout" class="space-y-8">
        <div
            v-for="month in months"
            :key="`${month.year}-${month.month}`"
            class="space-y-3"
          >
            <MonthAccordionHeader
              :label="month.label"
              :counts="month.counts"
              :is-empty="month.isEmpty"
              :expanded="isMonthExpanded(month.year, month.month)"
              :is-current="month.year === todayYear && month.month === todayMonth"
              @toggle="toggleMonth(month.year, month.month)"
            />

            <div v-if="isMonthExpanded(month.year, month.month)" class="space-y-2">
              <MonthFlowRows
                :days="month.visibleDays"
                :get-day="getDay"
                :today="today"
                @open-day="handleCardClick"
              />
            </div>
          </div>
        </div>

        <!-- Calendar Layout -->
        <div v-else-if="isCalendarLayout" class="space-y-8">
          <div
            v-for="month in weeksByMonth"
            :key="`${month.year}-${month.month}`"
            class="space-y-4"
          >
            <MonthAccordionHeader
              :label="month.label"
              :counts="month.counts"
              :is-empty="month.isEmpty"
              :expanded="isMonthExpanded(month.year, month.month)"
              :is-current="month.year === todayYear && month.month === todayMonth"
              @toggle="toggleMonth(month.year, month.month)"
            />

            <template v-if="isMonthExpanded(month.year, month.month)">
              <div class="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] items-center gap-x-2 px-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                <div></div>
                <span v-for="weekday in WEEKDAY_LABELS" :key="weekday" class="flex items-center justify-center">
                  {{ weekday }}
                </span>
              </div>

              <div v-if="month.weeks.length > 0" class="space-y-3">
                <div
                  v-for="week in month.weeks"
                  :key="`${week.id}-${month.year}-${month.month}`"
                  class="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] items-stretch gap-x-2"
                >
                  <div class="flex h-full items-center justify-center">
                    <span class="text-[11px] uppercase tracking-wide text-muted">W{{ week.weekNumber }}</span>
                  </div>
                  <template v-for="(slot, slotIdx) in week.slots" :key="`${week.id}-${slotIdx}`">
                    <DiaryCard
                      v-if="slot"
                      class="h-full"
                      layout="fill"
                      :show-weekday="false"
                      :date-key="slot"
                      :entry="getDay(slot)"
                      :is-today="slot === today"
                      @click="handleCardClick(slot)"
                    />
                    <div v-else class="h-full" aria-hidden="true" />
                  </template>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- Week Flow Layout -->
        <div v-else class="space-y-8">
          <div
            v-for="month in weeksByMonth"
            :key="`${month.year}-${month.month}`"
            class="space-y-4"
          >
            <MonthAccordionHeader
              :label="month.label"
              :counts="month.counts"
              :is-empty="month.isEmpty"
              :expanded="isMonthExpanded(month.year, month.month)"
              :is-current="month.year === todayYear && month.month === todayMonth"
              @toggle="toggleMonth(month.year, month.month)"
            />

            <div v-if="isMonthExpanded(month.year, month.month) && month.weeks.length > 0" class="space-y-3">
              <WeekFlowRow
                v-for="week in month.weeks"
                :key="`${week.id}-${month.year}-${month.month}`"
                :week="week"
                :get-day="getDay"
                :today="today"
                @open-day="handleCardClick"
              />
            </div>
          </div>
        </div>
        </template>
      </div>

      <!-- Diary Entry Modal -->
      <DiaryModal
        v-model:is-open="modalOpen"
        :date-key="selectedEntry || today"
        :entry="selectedEntry ? getDay(selectedEntry) : undefined"
        @close="handleModalClose"
        @save="handleModalSave"
      />

      <template #fallback>
        <div class="flex items-center justify-center py-12">
          <p class="text-muted">Loading diary...</p>
        </div>
      </template>
    </ClientOnly>
  </section>

  <section v-else-if="activeTab === 'habits'" class="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-12">
    <UCard class="w-full max-w-2xl space-y-3">
      <template #header>
        <h1 class="font-display text-xl font-semibold tracking-tight">
          Habits view coming soon
        </h1>
      </template>
      <p class="text-sm leading-relaxed text-muted">
        Once the habit board is migrated, this area will host the calendar grid, streak counters, and habit manager actions.
      </p>
    </UCard>
  </section>

  <section v-else-if="activeTab === 'milestones'" class="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-12">
    <UCard class="w-full max-w-2xl space-y-3">
      <template #header>
        <h1 class="font-display text-xl font-semibold tracking-tight">
          Milestones view coming soon
        </h1>
      </template>
      <p class="text-sm leading-relaxed text-muted">
        This area will showcase your key achievements, goals reached, and significant moments in your tracking journey.
      </p>
    </UCard>
  </section>
</template>
