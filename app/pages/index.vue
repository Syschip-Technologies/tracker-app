<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useViewTab } from '~/composables/useViewTab';
import { useSaveStatus } from '~/composables/useSaveStatus';
import { useDiaryData } from '~/composables/useDiaryData';
import { getMonthDays, monthLabel, todayKey } from '~/utils/dates';
import DiaryCard from '~/components/diary/DiaryCard.vue';
import DiaryModal from '~/components/diary/DiaryModal.vue';
import { useViewPreference } from '~/composables/useViewPreference';

// Client-only rendering for diary to avoid SSR width issues
definePageMeta({ ssr: false });

const { tab } = useViewTab();
const { setStatus } = useSaveStatus();
const { mode, showMonthFlowWeekSeparator, diaryLayout } = useViewPreference();
const isMonthFlowLayout = computed(() => diaryLayout.value === 'month-flow');
const isCalendarLayout = computed(() => diaryLayout.value === 'calendar');
const isWeekFlowLayout = computed(() => diaryLayout.value === 'week-flow');
const {
  data: diaryData,
  loadData,
  getDay,
  upsertDay,
  loading: diaryLoading,
  error: diaryError
} = useDiaryData();

const today = todayKey();
const selectedEntry = ref<string | null>(null);
const modalOpen = ref(false);
const saving = ref(false);
const currentMonthRef = ref<HTMLElement | null>(null);
const ready = ref(false);

const MONTH_START_YEAR = 2025;
const MONTH_START_MONTH = 8;

const [todayYearStr = '0', todayMonthStr = '0'] = today.split('-');
const todayYear = Number.parseInt(todayYearStr, 10);
const todayMonth = Number.parseInt(todayMonthStr, 10);

const todayBeforeStart =
  todayYear < MONTH_START_YEAR ||
  (todayYear === MONTH_START_YEAR && todayMonth < MONTH_START_MONTH);

const effectiveEndYear = todayBeforeStart ? MONTH_START_YEAR : todayYear;
const effectiveEndMonth = todayBeforeStart ? MONTH_START_MONTH : todayMonth;

const totalMonths =
  (effectiveEndYear - MONTH_START_YEAR) * 12 + (effectiveEndMonth - MONTH_START_MONTH) + 1;

const months = computed(() => {
  const asc = Array.from({ length: Math.max(1, totalMonths) }, (_unused, index) => {
    let month = MONTH_START_MONTH + index;
    let year = MONTH_START_YEAR;

    while (month > 12) {
      month -= 12;
      year += 1;
    }

    const days = getMonthDays(year, month);
    const filteredDays = days.filter(dateKey => {
      const entry = getDay(dateKey);
      const hasText = (entry?.text ?? '').trim().length > 0;
      const hasDiary = (entry?.diaryEntry ?? '').trim().length > 0;
      const hasHabits = (entry?.completedHabits?.length ?? 0) > 0;
      const hasAny = hasText || hasDiary || hasHabits;
      const isToday = dateKey === today;
      const isPast = dateKey < today;
      // Restore: show empty past days too
      return hasAny || isToday || isPast;
    });

    let visibleDays: typeof days;
    if (filteredDays.length > 0) {
      visibleDays = filteredDays;
    } else if (todayBeforeStart) {
      visibleDays = [...days];
    } else {
      // Restore: include days up to today even if empty, for timeline feel
      visibleDays = days.filter(dateKey => dateKey <= today);
    }

    return {
      month,
      year,
      label: monthLabel(year, month),
      days,
      visibleDays,
      isCurrent: year === todayYear && month === todayMonth
    };
  });

  // Return in chronological order (oldest first)
  return asc;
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

// Utilities for scroll behavior
const SPACER_ID = 'diary-bottom-spacer';

const scrollToCurrentMonth = (aligned: boolean) => {
  if (!import.meta.client) return;
  const target = currentMonthRef.value;
  if (!target) return;

  if (aligned) {
    const header = document.querySelector('header') as HTMLElement | null;
    const headerHeight = header?.getBoundingClientRect().height || 0;
    const visualGap = 16; // small breathing room below header

    // Get the month title element for precise positioning
    const titleEl = target.querySelector('h2') as HTMLElement | null;
    const scrollEl = titleEl ?? target;

    // Wait for DOM to be ready, then calculate exact scroll position and spacer
    requestAnimationFrame(() => {
      const elementTop = scrollEl.getBoundingClientRect().top;
      const currentScroll = window.scrollY || window.pageYOffset;
      
      // Calculate target scroll position
      const targetScroll = currentScroll + elementTop - headerHeight - visualGap;

      // Calculate exact spacer needed to prevent over-scrolling
      const viewportHeight = window.innerHeight;
      const documentHeight = document.documentElement.scrollHeight;
      const requiredDocHeight = targetScroll + viewportHeight;
      const spacerNeeded = Math.max(0, requiredDocHeight - documentHeight);

      // Add or update spacer with exact height
      let spacer = document.getElementById(SPACER_ID);
      if (!spacer) {
        spacer = document.createElement('div');
        spacer.id = SPACER_ID;
        spacer.style.width = '100%';
        const main = document.querySelector('main');
        if (main) main.appendChild(spacer);
        else document.body.appendChild(spacer);
      }
      spacer.style.height = `${spacerNeeded}px`;

      // Scroll to position
      window.scrollTo({
        top: Math.max(0, targetScroll),
        behavior: 'smooth'
      });
    });
  } else {
    // Full view mode - remove spacer immediately to avoid extra space at bottom
    const spacer = document.getElementById(SPACER_ID);
    if (spacer && spacer.parentElement) {
      spacer.parentElement.removeChild(spacer);
    }
    
    // Simple scroll to current month at top without adding extra scrollable space
    // Use requestAnimationFrame to ensure spacer removal is complete
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
};

const scheduleScroll = (aligned: boolean, delay = 300) => {
  if (!import.meta.client) return;
  window.setTimeout(() => {
    scrollToCurrentMonth(aligned);
  }, delay);
};

const handleOpenDayModal = (event: any) => {
  const dateKey = event.detail?.dateKey;
  if (dateKey) {
    handleCardClick(dateKey);
  }
};

// Setup on mount
onMounted(async () => {
  try {
    await loadData();
  } finally {
    ready.value = true;
  }

  // Listen for open-day-modal event from sidebar
  window.addEventListener('open-day-modal', handleOpenDayModal);

  await nextTick();
  scheduleScroll(mode.value === 'current', 120);
});

onBeforeUnmount(() => {
  window.removeEventListener('open-day-modal', handleOpenDayModal);
});

// Save status simulation
watch(tab, () => {
  setStatus('Saving…');
  setTimeout(() => setStatus('Saved'), 400);
});

const handleCardClick = (dateKey: string) => {
  selectedEntry.value = dateKey;
  modalOpen.value = true;
};

const handleModalClose = async () => {
  if (saving.value) {
    let attempts = 0;
    while (saving.value && attempts < 50) {
      await new Promise(resolve => setTimeout(resolve, 100));
      attempts++;
    }
  }
  modalOpen.value = false;
  selectedEntry.value = null;
};

const handleModalSave = async (patch: any) => {
  if (!selectedEntry.value) return;

  try {
    saving.value = true;
    setStatus('Saving…');
    const entryKey = selectedEntry.value;
    await upsertDay(entryKey, patch);
    setStatus('Saved');
    selectedEntry.value = null;
  } catch (err) {
    setStatus('Error saving');
    throw err;
  } finally {
    saving.value = false;
  }
};

const activeTab = computed(() => tab.value);

// React to preference changes with delay for card measurements
watch(mode, async (val) => {
  if (!ready.value) return;
  // If switching to full view, immediately remove spacer
  if (val === 'none') {
    const spacer = document.getElementById(SPACER_ID);
    if (spacer && spacer.parentElement) {
      spacer.parentElement.removeChild(spacer);
    }
  }
  
  // Wait for DOM updates and card remeasurements before scrolling
  await nextTick();
  scheduleScroll(val === 'current', 300);
});

watch(diaryLayout, async () => {
  if (!ready.value) return;
  await nextTick();
  scheduleScroll(mode.value === 'current', 200);
});
</script>

<template>
  <section v-if="activeTab === 'diary'" class="-mt-6 pb-0 sm:-mt-8">
    <ClientOnly>
      <template v-if="ready">
        <div class="-mx-3 sm:-mx-8 lg:-mx-12">
          <UAlert v-if="diaryError" color="error" variant="soft" class="mb-4 mx-3 sm:mx-8 lg:mx-12">
            {{ diaryError }}
          </UAlert>
          <!-- Months stacked vertically -->
          <div v-if="isMonthFlowLayout" class="space-y-8">
          <div
            v-for="month in months"
            :key="`${month.year}-${month.month}`"
            :ref="month.isCurrent ? (el) => currentMonthRef = el as HTMLElement : undefined"
            class="space-y-4"
          >
            <!-- Month header -->
            <h2 class="text-lg font-semibold text-default">
              {{ month.label }}
            </h2>
            
            <!-- Cards expanding horizontally -->
            <div class="flex flex-wrap gap-2 items-stretch">
              <template v-for="(dateKey, index) in month.visibleDays" :key="dateKey">
                <!-- Week divider before Monday (if not first day) -->
                <div
                  v-if="showMonthFlowWeekSeparator && index > 0 && new Date(dateKey).getDay() === 1"
                  class="mx-1 flex items-center self-stretch"
                >
                  <div class="w-[2.5px] h-[75%] bg-gray-300 dark:bg-gray-400" />
                </div>
                <DiaryCard
                  :date-key="dateKey"
                  :entry="getDay(dateKey)"
                  :is-today="dateKey === today"
                  @click="handleCardClick(dateKey)"
                />
              </template>
            </div>
          </div>
        </div>

        <div v-else-if="isCalendarLayout" class="space-y-8">
          <div
            v-for="month in weeksByMonth"
            :key="`${month.year}-${month.month}`"
            :ref="month.isCurrent ? (el) => currentMonthRef = el as HTMLElement : undefined"
            class="space-y-4"
          >
            <!-- Month header -->
            <h2 class="text-lg font-semibold text-default">
              {{ month.label }}
            </h2>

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
            <div v-else class="rounded-md border border-dashed border-default/60 px-4 py-6 text-sm text-muted">
              No entries captured for this month yet.
            </div>
          </div>
        </div>
        <div v-else class="space-y-8">
          <div
            v-for="month in weeksByMonth"
            :key="`${month.year}-${month.month}`"
            :ref="month.isCurrent ? (el) => currentMonthRef = el as HTMLElement : undefined"
            class="space-y-4"
          >
            <h2 class="text-lg font-semibold text-default">
              {{ month.label }}
            </h2>

            <div v-if="month.weeks.length > 0" class="space-y-3">
              <DiaryWeekFlowRow
                v-for="week in month.weeks"
                :key="`${week.id}-${month.year}-${month.month}`"
                :week="week"
                :get-day="getDay"
                :today="today"
                @open-day="handleCardClick"
              />
            </div>
            <div v-else class="rounded-md border border-dashed border-default/60 px-4 py-6 text-sm text-muted">
              No entries captured for this month yet.
            </div>
          </div>
        </div>
      </div>

      <!-- Diary Entry Modal -->
        <DiaryModal
          v-model:is-open="modalOpen"
          :date-key="selectedEntry || today"
          :entry="selectedEntry ? getDay(selectedEntry) : undefined"
          @close="handleModalClose"
          @save="handleModalSave"
        />
      </template>
      <template v-else>
        <div class="flex items-center justify-center py-12">
          <p class="text-muted">
            {{ diaryLoading ? 'Loading diary…' : 'Preparing diary view…' }}
          </p>
        </div>
      </template>

      <template #fallback>
        <div class="flex items-center justify-center py-12">
          <p class="text-muted">Loading diary...</p>
        </div>
      </template>
    </ClientOnly>
  </section>

  <section v-else class="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-12">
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
</template>
