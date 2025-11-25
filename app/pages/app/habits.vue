<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import type { Habit } from '~~/lib/domain/habits';
import { getHabitDayTileState, type HabitTileState } from '~~/lib/domain/habitProgress';
import { todayKey as makeTodayKey } from '~/utils/dates';

definePageMeta({ appView: 'habits' });

const habitsManager = useHabitsManager();
const habitsApi = useHabitsApi();
const { items: habits, loading: habitsLoading } = habitsApi;
const { byDate, fetchEntries } = useHabitEntries();

const normalizeDirection = (dir: any): 'at-least' | 'at-most' => {
  const d = String(dir || '').toLowerCase().replace(/_/g, '-').trim();
  if (['at-most', 'most', 'max', 'maximum', '<='].includes(d)) return 'at-most';
  return 'at-least';
};

const formatBooleanFrequency = (cfg: any) => {
  if (!cfg) return '';
  const count = Number(cfg.count || 0);
  const interval = Number(cfg.interval || 1);
  const unit = String(cfg.unit || 'day');
  const timesLabel = count === 1 ? 'time' : 'times';
  const periodUnit = interval === 1 ? unit : `${interval} ${unit}s`;
  return `${count} ${timesLabel} every ${periodUnit}`;
};

const formatMeasuredGoal = (cfg: any, dir: any) => {
  if (!cfg) return '';
  const direction = normalizeDirection(dir);
  const dirText = direction === 'at-least' ? 'At least' : 'At most';

  if (cfg.category === 'time') {
    if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
      return `${dirText} ${cfg.goalValue} ${(cfg.goalUnit || cfg.unit)}`;
    }
    if (cfg.goalParts) {
      const hh = cfg.goalParts.hh ?? 0;
      const mm = cfg.goalParts.mm ?? 0;
      const ss = cfg.goalParts.ss ?? 0;
      const fmt = (cfg.timeFormat || '').toLowerCase();
      const rendered =
        fmt === 'hh:mm:ss'
          ? `${hh}h ${mm}m ${ss}s`
          : fmt === 'hh:mm'
            ? `${hh}h ${mm}m`
            : fmt === 'mm:ss'
              ? `${mm}m ${ss}s`
              : `${hh}h ${mm}m ${ss}s`;
      return `${dirText} ${rendered}`;
    }
  }

  if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
    return `${dirText} ${cfg.goalValue} ${(cfg.goalUnit || cfg.unit)}`;
  }

  if (cfg.category === 'count' && cfg.everyCount) {
    const label = cfg.everyCount === 1 ? (cfg.countLabelSingular || 'time') : (cfg.countLabelPlural || 'times');
    const periodUnit = cfg.cadenceInterval === 1 ? cfg.cadenceUnit : `${cfg.cadenceInterval} ${cfg.cadenceUnit}s`;
    return `${cfg.everyCount} ${label} / ${periodUnit}`;
  }

  return `${dirText} ${cfg.category}`;
};

const formatMeasuredCadence = (cfg: any) => {
  if (!cfg) return '';
  const interval = Number(cfg.cadenceInterval || 1);
  const unit = String(cfg.cadenceUnit || 'day');
  const unitLabel = interval === 1 ? unit : `${interval} ${unit}s`;
  return `Every ${unitLabel}`;
};

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const keyToDate = (key: string) => {
  const [y, m, day] = key.split('-').map((p) => Number.parseInt(p, 10));
  return new Date(y, (m || 1) - 1, day || 1);
};

const todayKey = computed(() => makeTodayKey());

const DAY_WIDTH_PX = 36; // tile width (px)
const DAY_GAP_PX = 12; // horizontal gap between days (px)
const TILE_SLOT_PX = DAY_WIDTH_PX + DAY_GAP_PX; // total per-day slot

const timelineRef = ref<HTMLElement | null>(null);
const visibleCount = useState<number>('habits.timeline.visibleCount', () => 0);
const windowStart = useState<number>('habits.timeline.windowStart', () => 0);
const userAdjustedWindow = useState<boolean>('habits.timeline.userAdjustedWindow', () => false);
const timelineInitialised = useState<boolean>('habits.timeline.initialised', () => false);

const earliestStartDate = computed<string | null>(() => {
  if (!habits.value?.length) return null;
  return habits.value.reduce(
    (min, h) => (h.startDate < min ? h.startDate : min),
    habits.value[0].startDate
  );
});

const allDays = computed<string[]>(() => {
  const list: string[] = [];
  const today = keyToDate(todayKey.value);
  let start: Date;
  // Minimum window: allow scrolling back roughly 3 screens of days
  // even if there are no historic logs yet.
  const MIN_BACK_DAYS = 42;
  const fallbackStart = new Date(today);
  fallbackStart.setDate(fallbackStart.getDate() - (MIN_BACK_DAYS - 1));

  if (earliestStartDate.value) {
    const earliest = keyToDate(earliestStartDate.value);
    start = earliest < fallbackStart ? earliest : fallbackStart;
  } else {
    start = fallbackStart;
  }

  // Ensure start is not after today
  if (start > today) start = new Date(today);

  const cursor = new Date(start);
  while (cursor <= today) {
    list.push(toKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return list;
});

// Earliest index the window is allowed to scroll back to, based on logs / 30 days ago.
// We compute the earliest *window start* such that the window still contains the limit day,
// so near the boundary paging continues to move in full window-sized steps.
const earliestAllowedStartIndex = computed(() => {
  const days = allDays.value;
  const total = days.length;
  if (!total) return 0;

  const today = keyToDate(todayKey.value);
  const thirtyAgo = new Date(today);
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);
  const thirtyKey = toKey(thirtyAgo);

  const loggedDates = Object.keys(byDate.value || {});
  let earliestLogged: string | null = null;
  if (loggedDates.length) {
    earliestLogged = loggedDates.reduce((min, d) => (d < min ? d : min), loggedDates[0]);
  }

  let limitKey = thirtyKey;
  if (earliestLogged && earliestLogged < thirtyKey) {
    limitKey = earliestLogged;
  }

  const count = clampedVisibleCount.value || Math.min(14, total);
  const idx = days.findIndex((d) => d >= limitKey);
  if (idx === -1) return 0;

  const earliestStartForLimit = Math.max(0, idx - count + 1);
  return earliestStartForLimit;
});

const clampedVisibleCount = computed(() => {
  const DEFAULT_WINDOW_DAYS = 14;
  const total = allDays.value.length;
  if (!total) return 0;
  const base = visibleCount.value || Math.min(DEFAULT_WINDOW_DAYS, total);
  return Math.min(base, total);
});

const maxOffset = computed(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count || total <= count) return 0;
  return total - count;
});

const visibleDays = computed<string[]>(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return [];

  const maxStart = Math.max(0, total - count);
  const start = Math.min(Math.max(0, windowStart.value), maxStart);
  const end = start + count;
  return allDays.value.slice(start, end);
});

const todayIndex = computed(() => allDays.value.indexOf(todayKey.value));

const windowIncludesToday = computed(() => {
  const idx = todayIndex.value;
  if (idx === -1) return false;
  const count = clampedVisibleCount.value;
  if (!count) return false;
  const start = Math.min(
    Math.max(0, windowStart.value),
    Math.max(0, allDays.value.length - count)
  );
  const end = start + count - 1;
  return idx >= start && idx <= end;
});

const canPageLeft = computed(() => windowStart.value > earliestAllowedStartIndex.value);
const canPageRight = computed(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return false;
  if (windowIncludesToday.value) return false;
  return windowStart.value + count < total;
});

const loading = computed(() => habitsLoading.value && habits.value.length === 0);
const modalOpen = ref(false);
const modalHabit = ref<any | null>(null);
const modalDate = ref<string | null>(null);

const maxPageIndex = computed(() => {
  const size = clampedVisibleCount.value || 1;
  const total = allDays.value.length;
  if (!total || !size) return 0;
  const maxStart = Math.max(0, total - size);
  // Number of full window-sized steps from the rightmost window back to
  // the earliest possible window.
  return Math.ceil(maxStart / size);
});

const currentPageIndex = computed({
  // Slider index measured from the left, but windows are anchored from
  // the right so that the rightmost position always shows the window
  // containing today.
  get() {
    const size = clampedVisibleCount.value || 1;
    const total = allDays.value.length;
    if (!total || !size) return 0;
    const maxStart = Math.max(0, total - size);
    const maxIdx = maxPageIndex.value;
    if (maxIdx === 0) return 0;

    const raw = (maxStart - windowStart.value) / size;
    let fromRight = Number.isFinite(raw) ? Math.ceil(raw) : 0;
    fromRight = Math.min(Math.max(fromRight, 0), maxIdx);
    const idx = maxIdx - fromRight;
    return idx;
  },
  set(nextIndex: number) {
    const size = clampedVisibleCount.value || 1;
    const total = allDays.value.length;
    if (!total || !size) return;
    const maxStart = Math.max(0, total - size);
    const maxIdx = maxPageIndex.value;
    let idx = Math.min(Math.max(nextIndex, 0), maxIdx);
    const fromRight = maxIdx - idx;
    let start = maxStart - fromRight * size;
    if (start < 0) start = 0;
    windowStart.value = start;
    userAdjustedWindow.value = true;
  }
});

const ensureWindowPinnedToToday = () => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return;

  const idx = todayIndex.value === -1 ? total - 1 : todayIndex.value;
  const maxStart = Math.max(0, total - count);
  const rawStart = Math.min(Math.max(0, idx - (count - 1)), maxStart);
  const start = Math.max(earliestAllowedStartIndex.value, rawStart);
  windowStart.value = start;
};

let lastMeasuredWidth = 0;
let resizeObserver: ResizeObserver | null = null;

const recomputeVisibleCount = (containerWidth: number, options: { force?: boolean } = {}) => {
  if (!containerWidth) {
    // Degenerate case: fall back to a reasonable trailing window.
    const total = allDays.value.length;
    if (!total) {
      visibleCount.value = 0;
      windowStart.value = 0;
      return;
    }
    visibleCount.value = Math.min(total, 14);
    ensureWindowPinnedToToday();
    return;
  }
  const diff = Math.abs(containerWidth - lastMeasuredWidth);
  if (!options.force && diff < 4) return;
  lastMeasuredWidth = containerWidth;

  const total = allDays.value.length;
  if (!total) {
    visibleCount.value = 0;
    windowStart.value = 0;
    return;
  }

  // Max number of day slots that keeps gap at or below DAY_GAP_PX.
  const rawCount = Math.floor((containerWidth + DAY_GAP_PX) / TILE_SLOT_PX);
  const nextCount = Math.min(Math.max(rawCount, 1), total);
  const prevCount = clampedVisibleCount.value || nextCount;
  const prevStart = windowStart.value;
  const prevEnd = prevStart + prevCount - 1;

  visibleCount.value = nextCount;

  const maxStart = Math.max(0, total - nextCount);

  if (userAdjustedWindow.value) {
    const newStart = Math.min(Math.max(0, prevEnd - nextCount + 1), maxStart);
    windowStart.value = newStart;
  } else {
    ensureWindowPinnedToToday();
  }
};

const syncEntriesForRange = async () => {
  const ids = (habits.value || []).map((h) => h.id);
  const days = allDays.value;
  if (!ids.length || !days.length) return;
  await fetchEntries(ids, { from: days[0], to: days[days.length - 1] });
};

onMounted(async () => {
  // Ensure habits list is loaded using shared cached loader.
  await habitsApi.refresh({ silent: habits.value.length > 0 });

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      recomputeVisibleCount(entry.contentRect.width);
    });
  }

  await nextTick();
  const el = timelineRef.value;
  if (el) {
    const width = el.getBoundingClientRect().width;
    if (resizeObserver) {
      resizeObserver.observe(el);
    }
    recomputeVisibleCount(width, { force: true });
  } else {
    recomputeVisibleCount(0, { force: true });
  }

  // Entries fill in tile states but do not affect layout, so we can
  // load them without blocking initial UI.
  syncEntriesForRange();
});

onBeforeMount(() => {
  // For a fresh session (full reload / first visit), pin the window so
  // that the header row includes today. When navigating away and back
  // within the same session, preserve the previous windowStart instead.
  if (timelineInitialised.value) return;
  ensureWindowPinnedToToday();
  timelineInitialised.value = true;
});

watch(
  () => allDays.value.slice(),
  async () => {
    await syncEntriesForRange();
    if (timelineRef.value) {
      recomputeVisibleCount(
        timelineRef.value.getBoundingClientRect().width,
        { force: true }
      );
    }
  }
);

onBeforeUnmount(() => {
  if (resizeObserver && timelineRef.value) {
    resizeObserver.unobserve(timelineRef.value);
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
});

const tileStateFor = (habit: Habit, date: string): HabitTileState => {
  const entry = byDate.value[date]?.[habit.id];
  return getHabitDayTileState(habit, entry, date, todayKey.value);
};

const colorClass = (state: HabitTileState) => {
  if (state.color === 'success') return 'bg-green-500/80 border-green-600';
  if (state.color === 'warning') return 'bg-amber-400/70 border-amber-500';
  if (state.color === 'error') return 'bg-red-500/80 border-red-600';
  return 'bg-transparent border-default/60';
};

const pageLeft = () => {
  if (!canPageLeft.value) return;
  currentPageIndex.value = currentPageIndex.value - 1;
};

const pageRight = () => {
  if (!canPageRight.value) return;
  currentPageIndex.value = currentPageIndex.value + 1;
};

const timelineColsStyle = computed(() => {
  const count = visibleDays.value.length || 0;
  if (!count) return {};
  return {
    gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`
  };
});

const handleScrollbarInput = (event: Event) => {
  const target = event.target as HTMLInputElement | null;
  if (!target) return;
  const raw = Number.parseInt(target.value, 10);
  if (Number.isNaN(raw)) return;
  currentPageIndex.value = raw;
};

function openModal(habit: Habit, date: string) {
  modalHabit.value = habit;
  modalDate.value = date;
  modalOpen.value = true;
}

function handleSaved() {
  // Entries map is already updated via upsertLocal in HabitDayModal.
}
</script>

<template>
  <section class="-mt-6 pb-6 sm:-mt-8">
    <ClientOnly>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="h-6 w-36" />
              <USkeleton class="h-6 w-20" />
            </div>
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-2/3" />
          </div>
        </div>
      </template>

      <div v-if="loading" class="px-4 sm:px-6 lg:px-8 py-8">
        <div class="space-y-4">
          <div class="flex items-center gap-3">
            <USkeleton class="h-6 w-36" />
            <USkeleton class="h-6 w-20" />
          </div>
          <USkeleton class="h-24 w-full" />
          <USkeleton class="h-24 w-full" />
          <USkeleton class="h-24 w-2/3" />
        </div>
      </div>

      <div v-else class="-mx-3 sm:-mx-8 lg:-mx-12">
        <div class="overflow-x-hidden">
          <div class="grid grid-cols-[16rem_minmax(0,1fr)]">
            <!-- Header row -->
            <div
              class="sticky z-20 bg-default/95 backdrop-blur border-b border-r border-default/60"
            />
            <div class="border-b border-default/40">
              <div
                ref="timelineRef"
                class="relative px-4 sm:px-6 lg:px-8"
              >
                <div
                  class="habit-timeline-grid grid gap-3"
                  :style="timelineColsStyle"
                >
                  <div
                    v-for="d in visibleDays"
                    :key="d"
                    class="text-center"
                  >
                    <div class="text-[11px] text-muted">
                      {{ new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }) }}
                    </div>
                    <div class="text-sm font-semibold text-default">
                      {{ new Date(d + 'T00:00:00').getDate() }}
                    </div>
                  </div>
                </div>
                <UButton
                  icon="i-lucide-chevron-left"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :disabled="!canPageLeft"
                  class="absolute left-2 top-[55%] -translate-y-1/2"
                  @click="pageLeft"
                />
                <UButton
                  icon="i-lucide-chevron-right"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :disabled="!canPageRight"
                  class="absolute right-2 top-[55%] -translate-y-1/2"
                  @click="pageRight"
                />
              </div>
              <div class="px-4 sm:px-6 lg:px-8">
                <div class="relative h-3">
                  <div class="absolute inset-x-0 top-0 h-px bg-default/40" />
                  <div class="absolute inset-x-0 bottom-0 h-px bg-default/40" />
                  <input
                    type="range"
                    class="habit-scroll-range"
                    :min="0"
                    :max="maxPageIndex"
                    step="1"
                    :value="currentPageIndex"
                    @input="handleScrollbarInput"
                  >
                </div>
              </div>
            </div>

            <!-- Habits rows -->
            <template v-for="habit in habits" :key="habit.id">
              <!-- Info + actions (sticky) -->
              <div
                class="border-t border-default/40 sticky left-0 z-10 bg-default/90 backdrop-blur border-r border-default/60"
              >
                <div class="flex items-stretch gap-2 py-3 pr-4">
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-semibold text-default leading-snug break-words">
                      {{ habit.title }}
                    </div>
                    <div class="mt-1 text-xs text-muted flex flex-wrap items-center gap-2 leading-snug">
                      <template
                        v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean"
                      >
                        <span>
                          {{ normalizeDirection(habit.currentConfig.direction) === 'at-most' ? 'Limit to' : 'At least' }}
                        </span>
                        <span>·</span>
                        <span>
                          {{ formatBooleanFrequency(habit.currentConfig.boolean) }}
                        </span>
                      </template>
                      <template
                        v-else-if="habit.currentConfig?.trackingMode === 'measured' && habit.currentConfig.measured"
                      >
                        <span>
                          {{ formatMeasuredGoal(habit.currentConfig.measured, habit.currentConfig.direction) }}
                        </span>
                        <span>·</span>
                        <span>
                          {{ formatMeasuredCadence(habit.currentConfig.measured) }}
                        </span>
                      </template>
                    </div>
                  </div>

                  <div class="flex items-center justify-end gap-1 shrink-0 w-[88px]">
                    <UButton
                      size="xs"
                      color="primary"
                      class="flex flex-col items-center justify-center leading-tight px-2 py-1"
                      @click="openModal(habit, todayKey)"
                    >
                      <span>Log</span>
                      <span>Today</span>
                    </UButton>
                    <UDropdownMenu :items="[[{ label: 'Show chart (coming soon)', disabled: true }]]">
                      <UButton
                        icon="i-lucide-more-vertical"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                      />
                    </UDropdownMenu>
                  </div>
                </div>
              </div>

              <!-- Tiles -->
              <div class="border-t border-default/40">
                <div class="px-4 py-3 sm:px-6 lg:px-8">
                  <div class="habit-timeline-grid grid gap-3" :style="timelineColsStyle">
                    <div
                      v-for="d in visibleDays"
                      :key="d + habit.id"
                      class="flex items-center justify-center"
                    >
                      <button
                        class="h-9 w-9 rounded-md border transition-colors flex items-center justify-center relative"
                        :class="colorClass(tileStateFor(habit, d))"
                        @click="openModal(habit, d)"
                      >
                        <span
                          v-if="tileStateFor(habit, d).badge"
                          class="text-[11px] font-semibold text-default"
                        >
                          {{ tileStateFor(habit, d).badge }}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>

        <HabitDayModal
          v-model:open="modalOpen"
          :habit="modalHabit"
          :date="modalDate"
          @saved="handleSaved"
        />
      </div>
    </ClientOnly>
  </section>
</template>

<style scoped>
.habit-scroll-range {
  position: absolute;
  left: 0;
  right: 0;
  top: auto;
  bottom: 0;
  margin: 0;
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 9999px;
  background-color: transparent;
  border: none;
  cursor: pointer;
}
.habit-scroll-range:focus-visible {
  outline: none;
}
.habit-scroll-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 40px;
  height: 4px;
  border-radius: 9999px;
  background-color: var(--ui-primary);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-border) 60%, transparent);
  background-image:
    linear-gradient(
      to right,
      color-mix(in srgb, var(--ui-border) 70%, transparent),
      color-mix(in srgb, var(--ui-border) 70%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    );
  background-repeat: no-repeat;
  background-position: center center, left 1px center, right 1px center;
  background-size: 70% 2px, 1px 4px, 1px 4px;
}
.habit-scroll-range::-moz-range-thumb {
  -moz-appearance: none;
  appearance: none;
  width: 40px;
  height: 4px;
  border-radius: 9999px;
  background-color: var(--ui-primary);
  border: 1px solid color-mix(in srgb, var(--ui-border) 60%, transparent);
  background-image:
    linear-gradient(
      to right,
      color-mix(in srgb, var(--ui-border) 70%, transparent),
      color-mix(in srgb, var(--ui-border) 70%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    );
  background-repeat: no-repeat;
  background-position: center center, left 1px center, right 1px center;
  background-size: 70% 2px, 1px 4px, 1px 4px;
}
.habit-scroll-range::-ms-thumb {
  width: 40px;
  height: 4px;
  border-radius: 9999px;
  background-color: var(--ui-primary);
  border: 1px solid color-mix(in srgb, var(--ui-border) 60%, transparent);
  background-image:
    linear-gradient(
      to right,
      color-mix(in srgb, var(--ui-border) 70%, transparent),
      color-mix(in srgb, var(--ui-border) 70%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--ui-border) 85%, transparent),
      color-mix(in srgb, var(--ui-border) 85%, transparent)
    );
  background-repeat: no-repeat;
  background-position: center center, left 1px center, right 1px center;
  background-size: 70% 2px, 1px 4px, 1px 4px;
}
.habit-scroll-range::-webkit-slider-runnable-track,
.habit-scroll-range::-moz-range-track,
.habit-scroll-range::-moz-range-progress,
.habit-scroll-range::-ms-track {
  height: 4px;
  border-radius: 9999px;
  background-color: transparent;
  border: none;
  color: transparent;
}

.habit-timeline-grid {
  transition: grid-template-columns 160ms ease-out;
}
</style>
