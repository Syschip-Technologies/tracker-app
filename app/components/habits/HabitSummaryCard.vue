<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import HabitProgressRing from '~/components/habits/HabitProgressRing.vue';
import type { HabitCardTone, HabitCardSummary, HabitPeriodMarker } from '~/components/habits/habitCardModels';

const props = defineProps<{
  summary: HabitCardSummary;
  deleting?: boolean;
}>();

const emit = defineEmits<{
  open: [habitId: string];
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
  if (props.summary.outlineTone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_26%,var(--ui-border))] bg-[var(--ui-bg)]';
  }
  if (props.summary.outlineTone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_28%,var(--ui-border))] bg-[var(--ui-bg)]';
  }
  return 'border-default/80 bg-[var(--ui-bg)]';
});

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

const openCard = () => emit('open', props.summary.habit.id);

const onCardKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  openCard();
};

const isSingleDayLayout = computed(() => props.summary.progress.layout === 'single-day');
const showStreak = computed(() => props.summary.streak > 0);
const isBinaryCard = computed(() => props.summary.isBinaryGoal);
const titleInfoRows = computed(() => {
  const rows = [props.summary.cadenceLabel];
  if (props.summary.description) rows.push(`Description: ${props.summary.description}`);
  return rows.filter(Boolean);
});

const shortWindowGridClass = computed(() => {
  const count = props.summary.progress.markers.length;
  if (count <= 4) return 'grid-cols-4';
  return 'grid-cols-4';
});

const connectedColumns = computed(() => Math.min(Math.max(props.summary.progress.markers.length, 1), 10));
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

const isConnectedRowStart = (index: number) => index % connectedColumns.value === 0;
const isConnectedRowEnd = (index: number) => ((index + 1) % connectedColumns.value === 0) || index === props.summary.progress.markers.length - 1;
</script>

<template>
  <UCard
    :ui="{
      root: `rounded-[1.15rem] border shadow-sm ${cardClass}`,
      body: 'p-0'
    }"
  >
    <article
      class="group"
      role="button"
      tabindex="0"
      @click="openCard"
      @keydown="onCardKeydown"
    >
      <div class="flex h-full min-h-[13rem] flex-col gap-2">
        <div class="flex min-w-0 items-center justify-between gap-3">
          <div class="min-w-0 flex-1 pb-1">
            <UTooltip
              v-if="titleInfoRows.length"
              :delay-duration="0"
              :content="{ side: 'right', align: 'start', sideOffset: 8 }"
            >
              <template #content>
                <div class="space-y-1 text-xs">
                  <p
                    v-for="row in titleInfoRows"
                    :key="row"
                    class="max-w-[16rem] whitespace-normal leading-4"
                  >
                    {{ row }}
                  </p>
                </div>
              </template>

              <span class="inline-flex max-w-full align-top">
                <h2 class="min-w-0 whitespace-normal text-[16px] font-semibold leading-5 tracking-tight text-highlighted">
                  {{ summary.title }}
                </h2>
              </span>
            </UTooltip>

            <h2
              v-else
              class="min-w-0 whitespace-normal text-[16px] font-semibold leading-5 tracking-tight text-highlighted"
            >
              {{ summary.title }}
            </h2>
          </div>

          <div class="flex shrink-0 items-center self-center gap-2" @click.stop>
            <UBadge
              v-if="showStreak"
              :color="statusBadgeColor(summary.streakTone)"
              variant="soft"
              class="rounded-full text-[9px] font-semibold uppercase tracking-[0.12em]"
            >
              <span class="inline-flex items-center gap-1">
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
                class="size-6"
                :loading="deleting"
                :disabled="deleting"
              />
            </UDropdownMenu>
          </div>
        </div>

        <div
          class="grid flex-1 items-center border-t border-default/60 py-3 px-2.5"
          :class="isSingleDayLayout ? 'grid-cols-2' : 'grid-cols-[minmax(1rem,0.9fr)_minmax(0,2fr)]'"
        >
          <div
            class="flex justify-center self-stretch"
            :class="isSingleDayLayout ? 'items-center' : 'flex-col items-start gap-4'"
            @click.stop
          >
            <HabitProgressRing :ring="summary.progress.ring" :large="isBinaryCard" />

            <UButton
              v-if="!isSingleDayLayout"
              :label="summary.primaryActionLabel"
              color="primary"
              variant="subtle"
              size="xs"
              class="h-5.5 min-w-[72px] justify-center rounded-md px-2 text-xs"
              @click="emit('open', summary.habit.id)"
            />
          </div>

          <div
            class="flex min-w-0 self-stretch"
            :class="isSingleDayLayout ? 'items-center justify-center' : 'flex-col justify-center gap-3 pt-1'"
          >
            <div v-if="!isSingleDayLayout" class="space-y-1">
              <p class="text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                {{ summary.progress.rangeLabel }}
              </p>
            </div>

            <UButton
              v-if="isSingleDayLayout"
              :label="summary.primaryActionLabel"
              color="primary"
              variant="subtle"
              size="xs"
              :aria-label="summary.primaryActionLabel"
              class="justify-center text-[10px]"
              :class="isBinaryCard ? 'size-[78px] rounded-full px-3 py-3 text-[11px] leading-3 text-center whitespace-normal' : 'h-5.5 min-w-[78px] rounded-md px-2'"
              @click="emit('open', summary.habit.id)"
            />

            <div
              v-if="summary.progress.layout === 'day-tiles'"
              class="grid max-w-full grid-cols-4 gap-1.5"
              :class="shortWindowGridClass"
            >
              <UTooltip
                v-for="marker in summary.progress.markers"
                :key="marker.key"
                :text="marker.tooltip"
                :delay-duration="0"
              >
                <div
                  class="relative overflow-hidden rounded-[0.8rem] border px-1.5 py-1.5 text-center"
                  :class="[markerShellClass(marker), marker.isToday ? 'ring-1 ring-primary/70 ring-inset' : '']"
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

                  <div class="relative space-y-0.5">
                    <p class="text-[9px] font-semibold uppercase tracking-[0.14em]">
                      {{ marker.label }}
                    </p>
                    <p class="text-[9px] text-muted">
                      {{ marker.dateLabel }}
                    </p>
                  </div>
                </div>
              </UTooltip>
            </div>

            <div
              v-else-if="summary.progress.layout === 'connected-dots'"
              class="grid gap-x-1.5 gap-y-1.5"
              :style="connectedGridStyle"
            >
              <UTooltip
                v-for="(marker, index) in summary.progress.markers"
                :key="marker.key"
                :text="marker.tooltip"
                :delay-duration="0"
              >
                <div class="relative flex h-3.5 items-center justify-center">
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
                    :class="[markerShellClass(marker), marker.isToday ? 'ring-1 ring-primary/70 ring-offset-1 ring-offset-[var(--ui-bg)]' : '']"
                  >
                    <div
                      v-if="marker.fill > 0 && !marker.isInactive"
                      class="absolute inset-x-0 bottom-0 transition-all"
                      :class="markerFillClass(marker)"
                      :style="{ height: `${Math.max(22, Math.min(marker.fill, 1) * 100)}%` }"
                    />
                  </div>
                </div>
              </UTooltip>
            </div>
          </div>
        </div>

        <HabitHistoryRow
          :items="summary.historyItems"
          :label="summary.historyLabel"
          :count-label="summary.historyCountLabel"
          :period-label="summary.historyPeriodLabel"
        />
      </div>
    </article>
  </UCard>
</template>
