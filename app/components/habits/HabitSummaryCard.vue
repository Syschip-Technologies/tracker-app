<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import HabitProgressRing from '~/components/habits/HabitProgressRing.vue';
import type { HabitCardTone, HabitCardSummary, HabitHistoryItem, HabitPeriodMarker } from '~/components/habits/habitCardModels';

const props = defineProps<{
  summary: HabitCardSummary;
  showHistoryFooter?: boolean;
  showStreakPill?: boolean;
  usePartialFill?: boolean;
  deleting?: boolean;
}>();

const emit = defineEmits<{
  open: [habitId: string, dateKey?: string];
  chart: [habitId: string];
  edit: [habitId: string];
  delete: [habitId: string];
}>();

const statusBadgeColor = (tone: HabitCardTone) => {
  if (tone === 'success') return 'success';
  if (tone === 'warning') return 'warning';
  if (tone === 'error') return 'error';
  return 'neutral';
};

const cardClass = computed(() => {
  return 'border-default/80 bg-[var(--habit-glass-neutral-bg)]';
});

const showStatusPill = computed(() => ['due-today', 'behind'].includes(props.summary.sectionKey));

const statusPillClass = (tone: HabitCardTone) => {
  if (tone === 'warning') {
    return 'border-transparent bg-[var(--habit-pill-warning-bg)] text-[var(--habit-pill-warning-text)]';
  }
  if (tone === 'error') {
    return 'border-transparent bg-[var(--habit-glass-error-bg)] text-[var(--habit-mark-error)]';
  }
  return 'border-[color:var(--habit-glass-neutral-border)] bg-[var(--habit-glass-neutral-bg)] text-muted';
};

const menuItems = computed<DropdownMenuItem[][]>(() => [[
  { label: 'Chart', icon: 'i-lucide-bar-chart-3', onSelect: () => emit('chart', props.summary.habit.id) },
  { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => emit('edit', props.summary.habit.id) },
  {
    label: 'Delete',
    icon: 'i-lucide-trash-2',
    color: 'error',
    disabled: !!props.deleting,
    onSelect: () => emit('delete', props.summary.habit.id)
  }
]]);

const historyItems = computed(() => props.summary.historyItems);
const defaultHistoryKey = computed(() => historyItems.value.find((item) => item.isCurrent)?.key || historyItems.value.at(-1)?.key || '');
const activeHistoryKey = ref('');

watch(
  historyItems,
  (items) => {
    if (!items.length) {
      activeHistoryKey.value = '';
      return;
    }
    if (items.some((item) => item.key === activeHistoryKey.value)) return;
    activeHistoryKey.value = defaultHistoryKey.value;
  },
  { immediate: true }
);

const activeHistoryIndex = computed(() => {
  const index = historyItems.value.findIndex((item) => item.key === activeHistoryKey.value);
  return index >= 0 ? index : Math.max(historyItems.value.length - 1, 0);
});
const activeHistoryItem = computed<HabitHistoryItem | null>(() => historyItems.value[activeHistoryIndex.value] || null);
const activeProgress = computed(() => activeHistoryItem.value?.progress || props.summary.progress);
const isSingleDayLayout = computed(() => activeProgress.value.layout === 'single-day');
const showStreak = computed(() => props.showStreakPill !== false && props.summary.streak > 0);
const isBinaryCard = computed(() => props.summary.isBinaryGoal && isSingleDayLayout.value);
const activeHistoryLabel = computed(() => activeHistoryItem.value?.label || activeProgress.value.rangeLabel);
const activeDateKey = computed(() => {
  const key = activeHistoryItem.value?.key || '';
  return key.includes(':') ? undefined : key;
});
const periodContainsToday = computed(() => historyItems.value.some((item) => item.key === activeHistoryKey.value && item.isCurrent));
const dailyWeekdayLabel = computed(() => {
  if (!activeDateKey.value) return '';
  const [y = '1970', m = '1', d = '1'] = activeDateKey.value.split('-');
  const date = new Date(Date.UTC(Number.parseInt(y, 10), Number.parseInt(m, 10) - 1, Number.parseInt(d, 10)));
  const day = date.getUTCDay(); // Sun=0..Sat=6
  const isoIndex = (day + 6) % 7; // Mon=0..Sun=6
  const labels = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  return labels[isoIndex] ?? '';
});
const dailyActionLabel = computed(() => {
  if (!isSingleDayLayout.value) return props.summary.primaryActionLabel;
  if (periodContainsToday.value) return props.summary.primaryActionLabel;
  if (!activeDateKey.value) return props.summary.primaryActionLabel;
  const [year, month, day] = activeDateKey.value.split('-');
  return `Log ${Number(day)}/${Number(month)}`;
});
const showPrimaryAction = computed(() => {
  if (isSingleDayLayout.value) return true;
  return periodContainsToday.value;
});
const titleInfoRows = computed(() => {
  const rows = [props.summary.cadenceLabel];
  if (props.summary.description) rows.push(`Description: ${props.summary.description}`);
  return rows.filter(Boolean);
});
const titleTextClass = computed(() => {
  const length = props.summary.title.trim().length;
  if (length >= 38) return 'habit-title--xs';
  if (length >= 30) return 'habit-title--sm';
  if (length >= 22) return 'habit-title--md';
  return '';
});
const canSelectOlder = computed(() => activeHistoryIndex.value > 0);
const canSelectNewer = computed(() => activeHistoryIndex.value < historyItems.value.length - 1);

const shortWindowGridClass = computed(() => {
  const count = activeProgress.value.markers.length;
  if (count <= 4) return 'grid-cols-4';
  return 'grid-cols-4';
});

const normalizeFill = (value: number) => {
  const clamped = Math.max(0, Math.min(1, value || 0));
  if (clamped <= 0) return 0;
  return props.usePartialFill === false ? 1 : clamped;
};

const dailyMarker = computed<HabitPeriodMarker | null>(() => {
  if (!isSingleDayLayout.value) return null;
  const key = activeDateKey.value;
  if (!key) return null;
  // The habits page only builds markers for multi-day, so synthesize a marker
  // for single-day so visuals match cadence tiles (tone + partial fill).
  const list = activeProgress.value.markers;
  const existing = list.find((m) => m.key === key);
  if (existing) return existing;

  const tone = (activeProgress.value.ring.tone !== 'neutral'
    ? activeProgress.value.ring.tone
    : (activeHistoryItem.value?.tone ?? activeProgress.value.ring.tone)) as any;
  const fill = normalizeFill(activeProgress.value.ring.ratio || 0);
  const overFill = normalizeFill(activeProgress.value.ring.overRatio || 0);

  return {
    key,
    label: dailyWeekdayLabel.value,
    dateLabel: activeHistoryLabel.value,
    tooltip: '',
    tone,
    fill,
    overFill,
    isToday: periodContainsToday.value,
    isFuture: false
  } as HabitPeriodMarker;
});

const connectedColumns = computed(() => Math.min(Math.max(activeProgress.value.markers.length, 1), 10));
const connectedGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${connectedColumns.value}, minmax(0, 1fr))`
}));

const markerShellClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) return 'border-dashed border-default/70 bg-default/30 text-muted';
  if (marker.tone === 'success') {
    return 'border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_16%,transparent)] text-[var(--journal-green-text)]';
  }
  if (marker.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_86%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-yellow-bg)_14%,transparent)] text-[var(--journal-yellow-text)]';
  }
  if (marker.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_86%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-red-bg)_14%,transparent)] text-[var(--journal-red-text)]';
  }
  return 'border-default/80 bg-default/45 text-muted';
};

const markerFillClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (marker.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (marker.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_55%,transparent)]';
};

const markerExcessClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'bg-[color-mix(in_srgb,var(--journal-green-bg)_82%,var(--journal-green-fg))]';
  if (marker.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-transparent';
};

const markerInteractive = (marker: HabitPeriodMarker) => !marker.isInactive && !marker.isFuture;
const isConnectedRowStart = (index: number) => index % connectedColumns.value === 0;
const isConnectedRowEnd = (index: number) => ((index + 1) % connectedColumns.value === 0) || index === activeProgress.value.markers.length - 1;
const tooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[28rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

const selectHistory = (key: string) => {
  activeHistoryKey.value = key;
};

const selectRelativeHistory = (offset: number) => {
  const nextIndex = activeHistoryIndex.value + offset;
  if (nextIndex < 0 || nextIndex >= historyItems.value.length) return;
  const nextItem = historyItems.value[nextIndex];
  if (!nextItem) return;
  activeHistoryKey.value = nextItem.key;
};

const openMarker = (marker: HabitPeriodMarker) => {
  if (!markerInteractive(marker)) return;
  emit('open', props.summary.habit.id, marker.key);
};
</script>

<template>
  <UCard
    :ui="{
      root: `rounded-2xl border shadow-sm ${cardClass}`,
      body: 'p-0',
    }"
  >
    <article
      class="group habit-card"
    >
      <div class="flex h-full min-h-[13rem] flex-col gap-2">
        <div class="relative min-h-[2.75rem]">
          <div class="absolute left-0 top-1/2 flex min-w-0 -translate-y-1/2 items-center justify-start" @click.stop>
            <span
              v-if="showStatusPill"
              class="inline-flex min-w-[4rem] h-6 items-center justify-center rounded-full border px-2.5 text-[9px] font-semibold uppercase tracking-[0.12em]"
              :class="statusPillClass(summary.statusTone)"
            >
              {{ summary.statusLabel }}
            </span>
          </div>

          <div class="flex min-h-[2.75rem] items-center justify-center px-[5.5rem] text-center">
            <UTooltip
              v-if="titleInfoRows.length"
              :delay-duration="0"
              :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
              :ui="tooltipUi"
            >
              <template #content>
                <div class="flex flex-col gap-1 text-xs">
                  <p
                    v-for="row in titleInfoRows"
                    :key="row"
                    class="whitespace-normal leading-4"
                  >
                    {{ row }}
                  </p>
                </div>
              </template>

              <span class="inline-flex max-w-full justify-center align-top">
                <h2 class="habit-title min-w-[8rem] whitespace-normal text-center font-semibold tracking-tight text-highlighted" :class="titleTextClass">
                  {{ summary.title }}
                </h2>
              </span>
            </UTooltip>

            <h2
              v-else
              class="habit-title min-w-[8rem] whitespace-normal text-center font-semibold tracking-tight text-highlighted"
              :class="titleTextClass"
            >
              {{ summary.title }}
            </h2>
          </div>

          <div class="absolute right-0 top-1/2 flex min-w-0 -translate-y-1/2 items-center justify-end" @click.stop>
            <UBadge
              v-if="showStreak"
              color="neutral"
              variant="soft"
              class="flex h-8 items-center justify-center rounded-full bg-transparent font-semibold uppercase tracking-[0.12em] text-[11px]"
            >
              <span class="inline-flex items-center">
                <span>🔥</span>
                <span class="tabular-nums">{{ summary.streak }}</span>
              </span>
            </UBadge>

            <UDropdownMenu
              :items="menuItems"
              :content="{ side: 'bottom', align: 'end', sideOffset: 8 }"
            >
              <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                size="xs"
                class="size-7 min-w-[1.75rem] p-0 flex items-center justify-center [&_svg]:mx-auto"
                :loading="deleting"
                :disabled="deleting"
              />
            </UDropdownMenu>
          </div>
        </div>

        <div class="grid flex-1 grid-cols-[0.1rem_minmax(0,1fr)_0.1rem] items-stretch border-t border-default/60">
          <div class="flex items-center justify-center" @click.stop>
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              size="xs"
              class="size-6 rounded-full -ml-4 text-[var(--ui-color-neutral-400)] dark:text-[var(--ui-color-neutral-500)]"
              :disabled="!canSelectOlder"
              @click="selectRelativeHistory(-1)"
            />
          </div>

          <div
            class="grid min-h-[9.75rem] flex-1 items-stretch px-2"
            :class="isSingleDayLayout ? 'grid-cols-[1fr_1fr] gap-3' : 'grid-cols-[2fr_1fr] gap-6'"
          >
            <template v-if="isSingleDayLayout">
              <template v-if="showPrimaryAction">
                <div class="flex min-w-0 flex-col items-center justify-center gap-3 self-stretch" @click.stop>
                  <p class="text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                    {{ activeHistoryLabel }}
                  </p>
                  <button
                    type="button"
                    class="block rounded-lg aspect-square focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :aria-label="activeHistoryLabel"
                    @click.stop="emit('open', summary.habit.id, activeDateKey)"
                  >
                    <div
                      class="relative overflow-hidden rounded-md border px-1.5 py-1.5 text-center transition duration-150"
                      :class="[
                        dailyMarker ? markerShellClass(dailyMarker) : 'border-default/80 bg-default/35 text-muted',
                        periodContainsToday ? 'border-primary/80 ring-1 ring-primary/80' : '',
                        'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_8px_16px_rgba(0,0,0,0.14)]'
                      ]"
                    >
                      <div
                        v-if="dailyMarker && dailyMarker.fill > 0"
                        class="absolute inset-x-0 bottom-0 transition-all"
                        :class="markerFillClass(dailyMarker)"
                        :style="{ height: `${Math.max(10, Math.min(dailyMarker.fill, 1) * 100)}%` }"
                      />
                      <div class="relative flex min-h-[1.9rem] items-center justify-center">
                        <p class="text-[9px] font-semibold uppercase tracking-[0.14em]">
                          {{ dailyWeekdayLabel }}
                        </p>
                      </div>
                    </div>
                  </button>
                </div>

                <div class="flex min-w-0 flex-col items-center justify-center gap-3 self-stretch" @click.stop>
                  <HabitProgressRing :ring="activeProgress.ring" :large="false" />

                  <UButton
                    :label="dailyActionLabel"
                    color="primary"
                    variant="soft"
                    size="xs"
                    :aria-label="dailyActionLabel"
                    class="h-8 justify-center rounded-full px-4 text-center text-xs font-medium whitespace-normal"
                    @click="emit('open', summary.habit.id, activeDateKey)"
                  />
                </div>
              </template>

              <template v-else>
                <div class="flex min-w-0 flex-col items-center justify-center gap-1 self-stretch" @click.stop>
                  <p class="text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                    {{ activeHistoryLabel }}
                  </p>
                  <button
                    type="button"
                    class="block rounded-[0.9rem] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :aria-label="activeHistoryLabel"
                    @click.stop="emit('open', summary.habit.id, activeDateKey)"
                  >
                    <div
                      class="relative overflow-hidden rounded-md border px-1.5 py-1.5 text-center transition duration-150"
                      :class="[
                        dailyMarker ? markerShellClass(dailyMarker) : 'border-default/80 bg-default/35 text-muted',
                        periodContainsToday ? 'border-primary/80 ring-1 ring-primary/80' : '',
                        'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_8px_16px_rgba(0,0,0,0.14)]'
                      ]"
                    >
                      <div
                        v-if="dailyMarker && dailyMarker.fill > 0"
                        class="absolute inset-x-0 bottom-0 transition-all"
                        :class="markerFillClass(dailyMarker)"
                        :style="{ height: `${Math.max(10, Math.min(dailyMarker.fill, 1) * 100)}%` }"
                      />
                      <div class="relative flex min-h-[1.9rem] items-center justify-center">
                        <p class="text-[9px] font-semibold uppercase tracking-[0.14em]">
                          {{ dailyWeekdayLabel }}
                        </p>
                      </div>
                    </div>
                  </button>
                </div>

                <div class="flex min-w-0 items-center justify-center self-stretch" @click.stop>
                  <HabitProgressRing :ring="activeProgress.ring" :large="false" />
                </div>
              </template>
            </template>

            <div
              v-if="!isSingleDayLayout"
              class="min-w-0 self-stretch flex flex-col justify-center gap-3 pt-1"
            >
              <div class="space-y-1">
                <p class="text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {{ activeProgress.rangeLabel }}
                </p>
              </div>

              <div
                v-if="activeProgress.layout === 'day-tiles'"
                class="grid max-w-full grid-cols-4 gap-1.5"
                :class="shortWindowGridClass"
              >
                <UTooltip
                  v-for="marker in activeProgress.markers"
                  :key="marker.key"
                  :text="markerInteractive(marker) ? marker.tooltip : undefined"
                  :delay-duration="0"
                  :ui="tooltipUi"
                >
                  <button
                    type="button"
                    class="block rounded-[0.8rem] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="markerInteractive(marker) ? '' : 'pointer-events-none'"
                    :disabled="!markerInteractive(marker)"
                    @click.stop="openMarker(marker)"
                  >
                    <div
                      class="relative overflow-hidden rounded-md border px-1.5 py-1.5 text-center transition duration-150"
                      :class="[
                        markerShellClass(marker),
                        marker.isToday ? 'border-primary/80 ring-1 ring-primary/80' : '',
                        markerInteractive(marker) ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(0,0,0,0.18)]' : ''
                      ]"
                    >
                      <div
                        v-if="marker.fill > 0 && !marker.isInactive"
                        class="absolute inset-x-0 bottom-0 transition-all"
                        :class="markerFillClass(marker)"
                        :style="{ height: `${Math.max(10, Math.min(marker.fill, 1) * 100)}%` }"
                      />

                      <div
                        v-if="marker.overFill > 0 && !marker.isInactive"
                        class="absolute inset-x-0 top-0 h-1"
                        :class="markerExcessClass(marker)"
                        :style="{ width: `${Math.max(10, Math.min(marker.overFill, 1) * 100)}%` }"
                      />

                      <div class="relative flex min-h-[1.9rem] items-center justify-center">
                        <p class="text-[9px] font-semibold uppercase tracking-[0.14em]">
                          {{ marker.label }}
                        </p>
                      </div>
                    </div>
                  </button>
                </UTooltip>
              </div>

              <div
                v-else-if="activeProgress.layout === 'connected-dots'"
                class="grid gap-x-1.5 gap-y-1.5"
                :style="connectedGridStyle"
              >
                <UTooltip
                  v-for="(marker, index) in activeProgress.markers"
                  :key="marker.key"
                  :text="markerInteractive(marker) ? marker.tooltip : undefined"
                  :delay-duration="0"
                  :ui="tooltipUi"
                >
                  <button
                    type="button"
                    class="block rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="markerInteractive(marker) ? '' : 'pointer-events-none'"
                    :disabled="!markerInteractive(marker)"
                    @click.stop="openMarker(marker)"
                  >
                    <div class="relative flex h-3.5 items-center justify-center transition duration-150" :class="markerInteractive(marker) ? 'cursor-pointer hover:-translate-y-0.5' : ''">
                      <div
                        v-if="!isConnectedRowStart(index)"
                        class="absolute left-0 right-1/2 top-1/2 h-px -translate-y-1/2 bg-[color-mix(in_srgb,var(--ui-border)_58%,transparent)]"
                      />
                      <div
                        v-if="!isConnectedRowEnd(index)"
                        class="absolute left-1/2 right-0 top-1/2 h-px -translate-y-1/2 bg-[color-mix(in_srgb,var(--ui-border)_58%,transparent)]"
                      />

                      <div
                        class="relative flex size-3 items-center justify-center overflow-hidden rounded-full border bg-[var(--ui-bg)]"
                        :class="[
                          markerShellClass(marker),
                          marker.isToday ? 'border-primary/80 ring-1 ring-primary/80' : ''
                        ]"
                      >
                        <div
                          v-if="marker.fill > 0 && !marker.isInactive"
                          class="absolute inset-x-0 bottom-0 transition-all"
                          :class="markerFillClass(marker)"
                          :style="{ height: `${Math.max(22, Math.min(marker.fill, 1) * 100)}%` }"
                        />
                      </div>
                    </div>
                  </button>
                </UTooltip>
              </div>
            </div>

            <div
              v-if="!isSingleDayLayout"
              class="flex flex-col items-center justify-center gap-4 self-stretch"
              @click.stop
            >
              <HabitProgressRing :ring="activeProgress.ring" :large="false" />

              <UButton
                v-if="showPrimaryAction"
                :label="summary.primaryActionLabel"
                color="primary"
                variant="soft"
                size="xs"
                class="h-8 justify-center rounded-full px-4 text-center text-xs font-medium whitespace-normal"
                @click="emit('open', summary.habit.id)"
              />
            </div>
          </div>

          <div class="flex items-center justify-center" @click.stop>
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              size="xs"
              class="size-6 rounded-full ml-4 text-[var(--ui-color-neutral-400)] dark:text-[var(--ui-color-neutral-500)]"
              :disabled="!canSelectNewer"
              @click="selectRelativeHistory(1)"
            />
          </div>
        </div>

        <HabitHistoryRow
          v-if="showHistoryFooter !== false"
          :items="summary.historyItems"
          :label="summary.historyLabel"
          :count-label="summary.historyCountLabel"
          :period-label="summary.historyPeriodLabel"
          :selected-key="activeHistoryKey"
          @select="selectHistory"
        />
      </div>
    </article>
  </UCard>
</template>

<style scoped>
.habit-card {
  /* Allow container-based typography tweaks so titles shrink before wrapping. */
  container-type: inline-size;
}

.habit-title {
  font-size: 16px;
  line-height: 1.25rem;
}

@container (max-width: 420px) {
  .habit-title {
    font-size: 15px;
    line-height: 1.2rem;
  }
}

@container (max-width: 360px) {
  .habit-title {
    font-size: 14px;
    line-height: 1.15rem;
  }
}

.habit-title--md {
  font-size: 15px;
  line-height: 1.2rem;
}

.habit-title--sm {
  font-size: 14px;
  line-height: 1.15rem;
}

.habit-title--xs {
  font-size: 13px;
  line-height: 1.05rem;
}
</style>
