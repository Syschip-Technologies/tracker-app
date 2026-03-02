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
  if (props.summary.statusTone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_36%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-green-bg)_9%,transparent),transparent_42%)]';
  }
  if (props.summary.statusTone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_42%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-yellow-bg)_10%,transparent),transparent_42%)]';
  }
  if (props.summary.statusTone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_42%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-red-bg)_10%,transparent),transparent_42%)]';
  }
  return 'border-default/80 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ui-border)_10%,transparent),transparent_42%)]';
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

const shortWindowGridClass = computed(() => {
  const count = props.summary.progress.markers.length;
  if (count <= 2) return 'grid-cols-2';
  if (count === 3) return 'grid-cols-3';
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
      root: `rounded-[1.35rem] border shadow-sm ${cardClass}`,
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
      <div class="space-y-3.5 px-4 py-4 sm:px-5 sm:py-5">
        <div class="min-w-0 space-y-2">
          <div class="space-y-1">
            <h2 class="line-clamp-2 text-[14px] font-semibold leading-5 tracking-tight text-highlighted">
              {{ summary.title }}
            </h2>

            <div class="flex items-center gap-1.5">
              <p class="min-w-0 truncate text-[10px] uppercase tracking-[0.14em] text-muted">
                {{ summary.cadenceLabel }}
              </p>

              <UTooltip
                v-if="summary.description"
                :text="summary.description"
                :delay-duration="0"
              >
                <UIcon
                  name="i-lucide-circle-help"
                  class="size-3.5 shrink-0 text-muted transition-colors group-hover:text-default"
                />
              </UTooltip>
            </div>
          </div>

          <div class="flex min-w-0 items-center justify-between gap-2">
            <UBadge
              :color="statusBadgeColor(summary.statusTone)"
              variant="soft"
              class="max-w-full rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
            >
              <span class="truncate">
                {{ summary.statusLabel }}
              </span>
            </UBadge>

            <div class="flex shrink-0 items-center gap-1.5">
              <UBadge
                :color="statusBadgeColor(summary.streakTone)"
                variant="soft"
                class="rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
              >
                <span class="inline-flex items-center gap-1">
                  <span>🔥</span>
                  <span class="tabular-nums">{{ summary.streak }}</span>
                </span>
              </UBadge>

              <div @click.stop>
                <UDropdownMenu
                  :items="menuItems"
                  :content="{ side: 'bottom', align: 'end', sideOffset: 8 }"
                >
                  <UButton
                    icon="i-lucide-ellipsis-vertical"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    :loading="deleting"
                    :disabled="deleting"
                  />
                </UDropdownMenu>
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-[92px,1fr] gap-4 border-t border-default/60 pt-3">
          <div class="space-y-2.5" @click.stop>
            <HabitProgressRing :ring="summary.progress.ring" />

            <UButton
              :label="summary.primaryActionLabel"
              color="primary"
              variant="outline"
              size="xs"
              class="w-full justify-center rounded-full"
              @click="emit('open', summary.habit.id)"
            />
          </div>

          <div class="min-w-0 space-y-3">
            <div class="space-y-1">
              <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                {{ summary.progress.rangeLabel }}
              </p>
              <p class="text-xs leading-5 text-muted">
                {{ summary.progress.summaryLabel }}
              </p>
            </div>

            <div
              v-if="summary.progress.layout === 'day-tiles'"
              class="grid gap-1.5"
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
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em]">
                      {{ marker.label }}
                    </p>
                    <p class="text-[10px] text-muted">
                      {{ marker.dateLabel }}
                    </p>
                  </div>
                </div>
              </UTooltip>
            </div>

            <div
              v-else-if="summary.progress.layout === 'connected-dots'"
              class="grid gap-x-1.5 gap-y-2"
              :style="connectedGridStyle"
            >
              <UTooltip
                v-for="(marker, index) in summary.progress.markers"
                :key="marker.key"
                :text="marker.tooltip"
                :delay-duration="0"
              >
                <div class="relative flex h-4 items-center justify-center">
                  <div
                    v-if="!isConnectedRowStart(index)"
                    class="absolute left-0 right-1/2 top-1/2 h-px -translate-y-1/2 bg-[color-mix(in_srgb,var(--ui-border)_58%,transparent)]"
                  />
                  <div
                    v-if="!isConnectedRowEnd(index)"
                    class="absolute left-1/2 right-0 top-1/2 h-px -translate-y-1/2 bg-[color-mix(in_srgb,var(--ui-border)_58%,transparent)]"
                  />

                  <div
                    class="relative flex size-3.5 items-center justify-center overflow-hidden rounded-full border bg-[var(--ui-bg)]"
                    :class="[markerShellClass(marker), marker.isToday ? 'ring-1 ring-primary/70 ring-offset-1 ring-offset-[var(--ui-bg)]' : '']"
                  >
                    <div
                      v-if="marker.fill > 0 && !marker.isInactive"
                      class="absolute inset-x-0 bottom-0 transition-all"
                      :class="markerFillClass(marker)"
                      :style="{ height: `${Math.max(20, Math.min(marker.fill, 1) * 100)}%` }"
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
