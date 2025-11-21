<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import type { HabitV2 } from '~~/lib/domain/habits';
import { getHabitDayTileState, type HabitTileState } from '~~/lib/domain/habitProgress';

definePageMeta({ appView: 'habits' });

const habitsManager = useHabitsManager();
const { items: habits } = useHabitsApi();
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

const toKey = (d: Date) => d.toISOString().slice(0, 10);
const todayDate = computed(() => {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
});
const todayKey = computed(() => toKey(todayDate.value));

const INFO_COLUMN_WIDTH = 320;
const DAY_COLUMN_WIDTH = 44;
const DAY_COLUMN_GAP = 12;
const SLOT_WIDTH = DAY_COLUMN_WIDTH + DAY_COLUMN_GAP;
const ARROW_ALLOWANCE = 96;
const DEFAULT_LOOKBACK_DAYS = 45;

const viewportRef = ref<HTMLElement | null>(null);
const scrollbarTrackRef = ref<HTMLElement | null>(null);
const visibleCount = ref(14);
const windowStartIndex = ref(0);
const userPinnedToEnd = ref(true);
const windowInitialized = ref(false);
const trackMetrics = reactive({ width: 0, left: 0 });
const draggingThumb = ref(false);
const dragOffset = ref(0);

const earliestHabitDate = computed(() => {
  const startDates = (habits.value || [])
    .map(h => h.startDate)
    .filter((d): d is string => Boolean(d));
  if (!startDates.length) {
    const fallback = new Date(todayDate.value);
    fallback.setDate(fallback.getDate() - (DEFAULT_LOOKBACK_DAYS - 1));
    return fallback;
  }
  return startDates.reduce((earliest, key) => {
    const current = new Date(`${key}T00:00:00`);
    return current < earliest ? current : earliest;
  }, new Date(`${startDates[0]}T00:00:00`));
});

const allDays = computed(() => {
  const start = earliestHabitDate.value || todayDate.value;
  const list: string[] = [];
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const end = todayDate.value;
  while (cursor <= end) {
    list.push(toKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return list;
});

const visibleDays = computed(() => {
  if (!allDays.value.length) return [];
  return allDays.value.slice(windowStartIndex.value, windowStartIndex.value + visibleCount.value);
});

const dayRowWidth = computed(() => {
  const count = visibleDays.value.length;
  if (!count) return 0;
  return count * DAY_COLUMN_WIDTH + Math.max(0, count - 1) * DAY_COLUMN_GAP;
});

const gridStyle = computed(() => ({
  gridTemplateColumns: `var(--habit-info-width) repeat(${Math.max(visibleDays.value.length, 1)}, var(--habit-day-width))`,
  columnGap: 'var(--habit-day-gap)'
}));

const dayHeaderStyle = computed(() => ({
  gridTemplateColumns: `repeat(${Math.max(visibleDays.value.length, 1)}, var(--habit-day-width))`,
  columnGap: 'var(--habit-day-gap)',
  width: dayRowWidth.value ? `${dayRowWidth.value}px` : undefined
}));

const gridVars = computed(() => ({
  '--habit-info-width': `${INFO_COLUMN_WIDTH}px`,
  '--habit-day-width': `${DAY_COLUMN_WIDTH}px`,
  '--habit-day-gap': `${DAY_COLUMN_GAP}px`
}));

const infoSpacerStyle = computed(() => ({
  width: `${INFO_COLUMN_WIDTH}px`,
  marginRight: `${DAY_COLUMN_GAP}px`
}));

const trackStyle = computed(() => ({
  width: dayRowWidth.value ? `${dayRowWidth.value}px` : '0px'
}));

const maxWindowStart = computed(() => Math.max(0, allDays.value.length - visibleCount.value));
const canPagePrevious = computed(() => windowStartIndex.value > 0);
const canPageNext = computed(() => windowStartIndex.value < maxWindowStart.value);

const loading = ref(false);
const modalOpen = ref(false);
const modalHabit = ref<any | null>(null);
const modalDate = ref<string | null>(null);

const fetchedRange = ref<{ from: string; to: string } | null>(null);

function clampWindowIndex(index: number) {
  const maxStart = Math.max(0, allDays.value.length - visibleCount.value);
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(0, Math.round(index)), maxStart);
}

function setWindowTo(index: number) {
  const clamped = clampWindowIndex(index);
  if (clamped === windowStartIndex.value) {
    userPinnedToEnd.value = clamped === Math.max(0, allDays.value.length - visibleCount.value);
    return;
  }
  windowStartIndex.value = clamped;
  userPinnedToEnd.value = clamped === Math.max(0, allDays.value.length - visibleCount.value);
}

function adjustWindow(delta: number) {
  setWindowTo(windowStartIndex.value + delta);
}

async function ensureEntriesCoverage() {
  const ids = (habits.value || []).map(h => h.id);
  if (!ids.length || !allDays.value.length) return;
  const from = allDays.value[0];
  const to = allDays.value[allDays.value.length - 1];
  const current = fetchedRange.value;
  if (current && current.from <= from && current.to >= to) return;
  await fetchEntries(ids, { from, to });
  fetchedRange.value = { from, to };
}

function recomputeVisibleCount(width: number) {
  if (!width) return;
  const available = Math.max(width - INFO_COLUMN_WIDTH - ARROW_ALLOWANCE, SLOT_WIDTH);
  const next = Math.max(1, Math.min(30, Math.floor(available / SLOT_WIDTH)));
  if (next !== visibleCount.value) {
    visibleCount.value = next;
  }
}

function updateTrackMetrics() {
  if (!scrollbarTrackRef.value) return;
  const rect = scrollbarTrackRef.value.getBoundingClientRect();
  trackMetrics.width = rect.width;
  trackMetrics.left = rect.left;
}

const thumbWidth = computed(() => {
  if (!trackMetrics.width || !allDays.value.length) return 0;
  const ratio = visibleDays.value.length / allDays.value.length;
  const raw = trackMetrics.width * ratio;
  return Math.max(48, Math.min(trackMetrics.width, raw));
});

const thumbOffset = computed(() => {
  if (!trackMetrics.width || !allDays.value.length) return 0;
  const maxStartVal = Math.max(0, allDays.value.length - visibleCount.value);
  if (!maxStartVal || trackMetrics.width <= thumbWidth.value) return 0;
  const ratio = windowStartIndex.value / maxStartVal;
  return ratio * (trackMetrics.width - thumbWidth.value);
});

function startThumbDrag(event: PointerEvent) {
  if (!scrollbarTrackRef.value) return;
  draggingThumb.value = true;
  event.preventDefault();
  dragOffset.value = event.clientX - (trackMetrics.left + thumbOffset.value);
  window.addEventListener('pointermove', onThumbDrag);
  window.addEventListener('pointerup', stopThumbDrag);
}

function onThumbDrag(event: PointerEvent) {
  if (!draggingThumb.value || !trackMetrics.width) return;
  const maxTravel = Math.max(0, trackMetrics.width - thumbWidth.value);
  if (maxTravel === 0) return;
  const position = Math.min(Math.max(event.clientX - trackMetrics.left - dragOffset.value, 0), maxTravel);
  const ratio = position / maxTravel;
  const maxStartVal = Math.max(0, allDays.value.length - visibleCount.value);
  setWindowTo(ratio * maxStartVal);
}

function stopThumbDrag() {
  if (!draggingThumb.value) return;
  draggingThumb.value = false;
  window.removeEventListener('pointermove', onThumbDrag);
  window.removeEventListener('pointerup', stopThumbDrag);
}

function jumpToPosition(event: PointerEvent) {
  if (!scrollbarTrackRef.value || draggingThumb.value) return;
  const rect = scrollbarTrackRef.value.getBoundingClientRect();
  const relative = Math.min(Math.max(event.clientX - rect.left - thumbWidth.value / 2, 0), Math.max(0, rect.width - thumbWidth.value));
  const ratio = rect.width <= thumbWidth.value ? 0 : relative / (rect.width - thumbWidth.value);
  const maxStartVal = Math.max(0, allDays.value.length - visibleCount.value);
  setWindowTo(ratio * maxStartVal);
}

function goPrevWindow() {
  adjustWindow(-Math.max(1, visibleDays.value.length));
}

function goNextWindow() {
  adjustWindow(Math.max(1, visibleDays.value.length));
}

onMounted(async () => {
  loading.value = true;
  await habitsManager.open();
  await ensureEntriesCoverage();
  loading.value = false;

  if (viewportRef.value) {
    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      recomputeVisibleCount(entry.contentRect.width);
      updateTrackMetrics();
    });
    resizeObserver.observe(viewportRef.value);
    onBeforeUnmount(() => resizeObserver.disconnect());
    recomputeVisibleCount(viewportRef.value.clientWidth);
  }
});

let trackObserver: ResizeObserver | null = null;

watch(scrollbarTrackRef, el => {
  trackObserver?.disconnect();
  if (!el) return;
  trackObserver = new ResizeObserver(() => updateTrackMetrics());
  trackObserver.observe(el);
  updateTrackMetrics();
});

watch([habits, allDays], async () => {
  await ensureEntriesCoverage();
}, { immediate: true });

watch(allDays, () => {
  if (!allDays.value.length) {
    setWindowTo(0);
    return;
  }
  const maxStartVal = Math.max(0, allDays.value.length - visibleCount.value);
  if (!windowInitialized.value) {
    windowInitialized.value = true;
    setWindowTo(maxStartVal);
    return;
  }
  if (userPinnedToEnd.value) {
    setWindowTo(maxStartVal);
    return;
  }
  if (windowStartIndex.value > maxStartVal) {
    setWindowTo(maxStartVal);
  }
}, { immediate: true });

watch(visibleCount, (newCount, oldCount) => {
  if (!allDays.value.length || !windowInitialized.value) return;
  if (!oldCount) {
    setWindowTo(Math.max(0, allDays.value.length - newCount));
    return;
  }
  const prevEnd = windowStartIndex.value + oldCount;
  const newStart = Math.max(0, prevEnd - newCount);
  setWindowTo(newStart);
});

watch(visibleDays, async () => {
  await nextTick();
  updateTrackMetrics();
});

onBeforeUnmount(() => {
  trackObserver?.disconnect();
  trackObserver = null;
  window.removeEventListener('pointermove', onThumbDrag);
  window.removeEventListener('pointerup', stopThumbDrag);
});

const tileStateFor = (habit: HabitV2, date: string): HabitTileState => {
  const entry = byDate.value[date]?.[habit.id];
  return getHabitDayTileState(habit, entry, date, todayKey.value);
};

const colorClass = (state: HabitTileState) => {
  if (state.color === 'success') return 'bg-green-500/80 border-green-600';
  if (state.color === 'warning') return 'bg-amber-400/70 border-amber-500';
  if (state.color === 'error') return 'bg-red-500/80 border-red-600';
  return 'bg-transparent border-default/60';
};

function openModal(habit: HabitV2, date: string) {
  modalHabit.value = habit;
  modalDate.value = date;
  modalOpen.value = true;
}

function handleSaved() {
  // Entries map is already updated via upsertLocal in HabitDayModal.
}
</script>

<template>
  <section class="pb-6">
    <div ref="viewportRef" class="px-3 sm:px-6 lg:px-10">
      <div v-if="loading" class="py-10 text-sm text-muted">
        Loading habits…
      </div>

      <div v-else class="space-y-4" :style="gridVars">
        <div class="pt-2">
          <div class="flex items-center gap-2">
            <div class="shrink-0" :style="infoSpacerStyle" />
            <div class="flex items-center gap-2">
              <UButton
                icon="i-lucide-arrow-left"
                variant="soft"
                color="neutral"
                size="xs"
                :disabled="!canPagePrevious"
                @click="goPrevWindow"
              />
              <div
                class="grid text-center justify-start transition-[grid-template-columns] duration-200 ease-out"
                :style="dayHeaderStyle"
              >
                <div v-for="d in visibleDays" :key="`head-${d}`" class="pb-1">
                  <div class="text-[11px] uppercase tracking-wide text-muted">
                    {{ new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }) }}
                  </div>
                  <div class="text-sm font-semibold text-default">
                    {{ new Date(d + 'T00:00:00').getDate() }}
                  </div>
                </div>
              </div>
              <UButton
                icon="i-lucide-arrow-right"
                variant="soft"
                color="neutral"
                size="xs"
                :disabled="!canPageNext"
                @click="goNextWindow"
              />
            </div>
          </div>
          <div class="flex items-center gap-2 mt-2">
            <div class="shrink-0" :style="infoSpacerStyle" />
            <div
              ref="scrollbarTrackRef"
              class="relative h-2 rounded-full bg-default/25 cursor-pointer"
              :style="trackStyle"
              @pointerdown="jumpToPosition"
            >
              <button
                type="button"
                class="absolute top-1/2 -translate-y-1/2 h-3 rounded-full bg-primary text-primary-foreground shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label="Scroll habits timeline"
                :style="{ width: `${thumbWidth}px`, transform: `translateX(${thumbOffset}px)` }"
                @pointerdown.stop="startThumbDrag"
              />
            </div>
          </div>
        </div>

        <div
          class="grid auto-rows-auto justify-start transition-[grid-template-columns] duration-200 ease-out"
          :style="gridStyle"
        >
          <template v-for="habit in habits" :key="habit.id">
            <div
              class="sticky left-0 z-10 bg-default/95 backdrop-blur border-r border-b border-default/30 py-4 pr-4 flex gap-3"
              style="width: var(--habit-info-width)"
            >
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold text-default leading-snug break-words">
                  {{ habit.title }}
                </div>
                <div class="mt-1 text-xs text-muted flex flex-wrap items-center gap-x-3 gap-y-1 leading-snug">
                  <template
                    v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean"
                  >
                    <span>
                      {{ normalizeDirection(habit.currentConfig.direction) === 'at-most' ? 'Limit to' : 'At least' }}
                    </span>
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
                    <span>
                      {{ formatMeasuredCadence(habit.currentConfig.measured) }}
                    </span>
                  </template>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0 w-[104px] justify-end">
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

            <div
              v-for="d in visibleDays"
              :key="d + habit.id"
              class="py-4 flex items-center justify-center border-b border-default/30"
            >
              <button
                class="h-10 w-10 rounded-md border transition-colors flex items-center justify-center"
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
          </template>
        </div>
      </div>
    </div>

    <HabitDayModal
      v-model:open="modalOpen"
      :habit="modalHabit"
      :date="modalDate"
      @saved="handleSaved"
    />
  </section>
</template>
