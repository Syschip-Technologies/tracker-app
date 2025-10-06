<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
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
const { data, loadData, getDay, upsertDay } = useDiaryData();
const { mode } = useViewPreference();

const today = todayKey();
const selectedEntry = ref<string | null>(null);
const modalOpen = ref(false);
const currentMonthRef = ref<HTMLElement | null>(null);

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
    // Full view mode - remove spacer to avoid extra space at bottom
    const spacer = document.getElementById(SPACER_ID);
    if (spacer && spacer.parentElement) {
      spacer.parentElement.removeChild(spacer);
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const scheduleScroll = (aligned: boolean, delay = 120) => {
  if (!import.meta.client) return;
  window.setTimeout(() => scrollToCurrentMonth(aligned), delay);
};

// Load data on mount
onMounted(() => {
  loadData();
  
  // Listen for open-day-modal event from sidebar
  window.addEventListener('open-day-modal', (event: any) => {
    const dateKey = event.detail?.dateKey;
    if (dateKey) {
      handleCardClick(dateKey);
    }
  });

  // Initial scroll after DOM settles: align for 'current', simple for 'full'
  scheduleScroll(mode.value === 'current');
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

const handleModalClose = () => {
  modalOpen.value = false;
  selectedEntry.value = null;
};

const handleModalSave = async (patch: any) => {
  if (!selectedEntry.value) return;
  
  try {
    setStatus('Saving…');
    const entryKey = selectedEntry.value;
    await upsertDay(entryKey, patch);
    setStatus('Saved');
    
    // Clear selection immediately to prevent stale state
    selectedEntry.value = null;
  } catch (err) {
    console.error('Failed to save day entry:', err);
    setStatus('Error saving');
  }
};

const activeTab = computed(() => tab.value);

// React to preference changes immediately
watch(mode, (val) => {
  // When toggled in settings, apply scroll right away
  scheduleScroll(val === 'current', 60);
});
</script>

<template>
  <section v-if="activeTab === 'diary'" class="-mt-6 pb-12 sm:-mt-8">
    <ClientOnly>
      <div class="-mx-3 sm:-mx-8 lg:-mx-12">
        <!-- Months stacked vertically -->
        <div class="space-y-8">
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
                  v-if="index > 0 && new Date(dateKey).getDay() === 1"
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
