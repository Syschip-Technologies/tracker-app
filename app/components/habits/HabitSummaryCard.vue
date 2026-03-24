<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import type { HabitCardSummary, HabitPeriodMarker } from '~/components/habits/habitCardModels';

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

const cardClass = computed(() => {
  const baseSurface = 'bg-[var(--habit-glass-neutral-bg)]';
  if (props.summary.outlineTone === 'success') {
    return `border-transparent ring-2 ring-inset ring-[var(--habit-glass-success-border)] ${baseSurface}`;
  }
  if (props.summary.outlineTone === 'warning') {
    return `border-transparent ring-2 ring-inset ring-[var(--habit-glass-warning-border)] ${baseSurface}`;
  }
  if (props.summary.outlineTone === 'error') {
    return `border-transparent ring-2 ring-inset ring-[var(--habit-glass-error-border)] ${baseSurface}`;
  }
  return `border-[color:var(--habit-glass-neutral-border)] ${baseSurface}`;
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

const showStreak = computed(() => props.showStreakPill !== false && props.summary.streak > 0);

const titleTextClass = computed(() => {
  const length = props.summary.title.trim().length;
  if (length >= 38) return 'habit-title--xs';
  if (length >= 30) return 'habit-title--sm';
  if (length >= 22) return 'habit-title--md';
  return '';
});

const currentProgress = computed(() => props.summary.progress);

const normalizeDirection = (direction: unknown): 'at-least' | 'at-most' => {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
};

const normalizeFill = (value: number) => {
  const clamped = Math.max(0, Math.min(1, value || 0));
  if (clamped <= 0) return 0;
  return props.usePartialFill === false ? 1 : clamped;
};

const weekdayLabelFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const currentMarkers = computed<HabitPeriodMarker[]>(() => {
  if (currentProgress.value.layout !== 'single-day') return currentProgress.value.markers;

  const now = new Date();
  const weekday = weekdayLabelFormatter.format(now).slice(0, 2);
  return [{
    key: 'current',
    label: weekday,
    dateLabel: currentProgress.value.rangeLabel,
    tooltip: currentProgress.value.summaryLabel,
    tone: currentProgress.value.ring.tone,
    fill: normalizeFill(currentProgress.value.ring.ratio || 0),
    overFill: normalizeFill(currentProgress.value.ring.overRatio || 0),
    isToday: true,
    isFuture: false
  }];
});

const cycleColumns = computed(() => {
  const count = currentMarkers.value.length;
  if (count <= 7) return Math.max(count, 1);
  if (count <= 14) return 7;
  return 10;
});

const showWeekdayTileLabels = computed(() => currentMarkers.value.length <= 7);

const cycleGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${cycleColumns.value}, minmax(0, 1fr))`
}));

const centerDisplay = computed(() => {
  const config = props.summary.habit.currentConfig;
  const direction = normalizeDirection(config?.direction);
  const singleCheck = Boolean(
    config?.trackingMode === 'boolean'
    && config.boolean?.oncePerDay
    && (config.boolean.count || 1) === 1
  );

  if (singleCheck) {
    if (direction === 'at-most') {
      if (props.summary.sectionKey === 'behind' || currentProgress.value.ring.isOverLimit) {
        return { primary: 'Violated', secondary: null, caption: 'Today' };
      }
      if (props.summary.sectionKey === 'completed') {
        return { primary: 'Clear', secondary: null, caption: 'Today' };
      }
      return { primary: 'Open', secondary: null, caption: 'Today' };
    }

    return {
      primary: props.summary.sectionKey === 'completed' ? 'Done' : 'Not Done',
      secondary: null,
      caption: 'Today'
    };
  }

  return {
    primary: currentProgress.value.ring.centerText || props.summary.statusLabel,
    secondary: currentProgress.value.ring.centerHint || null,
    caption: currentProgress.value.summaryLabel
  };
});

const centerUnitLabel = computed(() => {
  const config = props.summary.habit.currentConfig;
  if (!config) return '';

  if (config.trackingMode === 'boolean') return '';

  const measured = config.measured;
  if (!measured) return props.summary.trackingLabel;

  if (measured.category === 'time') {
    const fmt = measured.timeFormat;
    if (fmt === 'hours') return 'Hrs';
    if (fmt === 'minutes') return 'Min';
    return 'Time';
  }

  if (measured.category === 'count') {
    const label = measured.countLabelPlural || measured.countLabelSingular || measured.unit || 'Count';
    return label;
  }

  return measured.unit || measured.goalUnit || measured.category;
});

const centerPrimaryParts = computed(() => {
  const primary = String(centerDisplay.value.primary ?? '').trim();
  const slashIndex = primary.indexOf('/');
  if (slashIndex === -1) return { main: primary, denom: null as string | null };
  return {
    main: primary.slice(0, slashIndex).trim(),
    denom: primary.slice(slashIndex).trim()
  };
});

const centerToneClass = computed(() => {
  const tone = currentProgress.value.ring.textTone || currentProgress.value.ring.tone;
  if (tone === 'success') return 'text-[var(--habit-mark-success)]';
  if (tone === 'warning') return 'text-[var(--habit-mark-warning)]';
  if (tone === 'error') return 'text-[var(--habit-mark-error)]';
  return 'text-highlighted';
});

const centerPanelClass = computed(() => {
  const tone = currentProgress.value.ring.tone;
  if (tone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_10%,transparent)]';
  }
  if (tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_11%,transparent)]';
  }
  if (tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_10%,transparent)]';
  }
  return 'border-[color:color-mix(in_srgb,var(--ui-border)_90%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg-muted)_72%,transparent)]';
});

const cardFillRatio = computed(() => {
  const ring = currentProgress.value.ring;
  const ratio = Math.max(ring.ratio || 0, ring.overRatio || 0, 0);
  return Math.max(0, Math.min(1, ratio));
});

const cardFillStyle = computed(() => {
  const tone = currentProgress.value.ring.tone;
  const heightPercent = Math.round(cardFillRatio.value * 100);

  if (heightPercent <= 0) {
    return { height: '0%' } as const;
  }

  const accent = tone === 'success'
    ? 'var(--journal-green-bg)'
    : tone === 'warning'
      ? 'var(--journal-yellow-bg)'
      : tone === 'error'
        ? 'var(--journal-red-bg)'
        : 'var(--ui-bg-muted)';

  const strong = `color-mix(in_srgb, ${accent} 18%, transparent)`;
  const soft = `color-mix(in_srgb, ${accent} 10%, transparent)`;

  return {
    height: `${heightPercent}%`,
    backgroundImage: `linear-gradient(180deg, transparent 0%, ${soft} 35%, ${strong} 100%)`
  } as const;
});

const actionLabel = computed(() => props.summary.primaryActionLabel);

const markerTooltipText = (marker: HabitPeriodMarker) => {
  if (marker.tooltip) return marker.tooltip;
  return marker.dateLabel || marker.label;
};

const markerShellClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) return 'border-dashed border-default/70 bg-default/30 text-muted';
  if (marker.tone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_72%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_12%,transparent)] text-[var(--journal-green-text)]';
  }
  if (marker.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_78%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_14%,transparent)] text-[var(--journal-yellow-text)]';
  }
  if (marker.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_78%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_14%,transparent)] text-[var(--journal-red-text)]';
  }
  return 'border-default/80 bg-default/40 text-muted';
};

const markerOutlineClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) return 'border-dashed border-default/70 bg-default/15';
  if (marker.tone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_44%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_6%,transparent)]';
  }
  if (marker.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_44%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_6%,transparent)]';
  }
  if (marker.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_44%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_6%,transparent)]';
  }
  return 'border-default/80 bg-default/10';
};

const markerTrackClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) return 'bg-default/25';
  if (marker.tone === 'success') return 'bg-[color-mix(in_srgb,var(--journal-green-bg)_16%,var(--ui-bg))]';
  if (marker.tone === 'warning') return 'bg-[color-mix(in_srgb,var(--journal-yellow-bg)_16%,var(--ui-bg))]';
  if (marker.tone === 'error') return 'bg-[color-mix(in_srgb,var(--journal-red-bg)_16%,var(--ui-bg))]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_26%,transparent)]';
};

const markerFillClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (marker.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (marker.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_55%,transparent)]';
};

const cycleTileClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) {
    return 'bg-default/20 text-muted';
  }
  if (marker.tone === 'success') {
    return 'bg-[color-mix(in_srgb,var(--journal-green-bg)_62%,var(--ui-bg))] text-[var(--journal-green-text)]';
  }
  if (marker.tone === 'warning') {
    return 'bg-[color-mix(in_srgb,var(--journal-yellow-bg)_64%,var(--ui-bg))] text-[var(--journal-yellow-text)]';
  }
  if (marker.tone === 'error') {
    return 'bg-[color-mix(in_srgb,var(--journal-red-bg)_62%,var(--ui-bg))] text-[var(--journal-red-text)]';
  }
  return 'bg-[color-mix(in_srgb,var(--ui-border)_18%,transparent)] text-muted';
};

const compactFillStyle = (marker: HabitPeriodMarker) => {
  const fill = marker.tone === 'error'
    ? Math.max(marker.fill, marker.overFill, 0.24)
    : Math.max(marker.fill, marker.overFill, marker.tone === 'neutral' ? 0.08 : 0.14);
  return { width: `${Math.round(Math.min(fill, 1) * 100)}%` };
};
</script>

<template>
  <UCard
    :ui="{
      root: `relative overflow-hidden rounded-[1.8rem] border shadow-sm ${cardClass}`,
      body: 'p-0',
    }"
  >
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 opacity-100"
      :style="cardFillStyle"
    />

    <article class="habit-card relative flex h-full min-h-[14.5rem] flex-col">
      <header class="flex items-start justify-between gap-4 px-[0.6rem] pb-2 pt-[0.6rem]">
        <div class="flex min-w-0 items-start gap-3">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-default/70 bg-[color:color-mix(in_srgb,var(--ui-bg)_82%,var(--ui-bg-muted))]">
            <UIcon :name="summary.iconName" class="size-5 text-primary" />
          </div>

          <div class="min-w-0 space-y-0.5">
            <h2 class="habit-title whitespace-normal font-semibold tracking-tight text-highlighted" :class="titleTextClass">
              {{ summary.title }}
            </h2>
          </div>
        </div>

        <div class="flex items-center gap-1.5" @click.stop>
          <UDropdownMenu
            :items="menuItems"
            :content="{ side: 'bottom', align: 'end', sideOffset: 8 }"
          >
            <UButton
              icon="i-lucide-ellipsis-vertical"
              color="neutral"
              variant="ghost"
              size="xs"
              class="size-7 min-w-[1.75rem] p-0 [&_svg]:mx-auto"
              :loading="deleting"
              :disabled="deleting"
            />
          </UDropdownMenu>
        </div>
      </header>

      <div class="flex flex-1 flex-col px-[0.6rem] pb-[0.6rem]">
        <div class="group/status relative flex flex-1 items-center justify-center py-3">
          <div class="text-center transition duration-150 group-hover/status:opacity-0 group-focus-within/status:opacity-0">
            <div class="inline-flex items-end justify-center gap-1">
              <span class="max-w-full whitespace-pre-line text-[2.15rem] font-semibold leading-none tracking-tight" :class="centerToneClass">
                {{ centerPrimaryParts.main }}
              </span>
              <span
                v-if="centerPrimaryParts.denom"
                class="pb-0.5 text-sm font-semibold leading-none text-muted"
              >
                {{ centerPrimaryParts.denom }}
              </span>
            </div>
            <div v-if="centerUnitLabel" class="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
              {{ centerUnitLabel }}
            </div>
          </div>

          <div class="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition duration-150 group-hover/status:opacity-100 group-focus-within/status:opacity-100">
            <UButton
              color="primary"
              size="sm"
              class="pointer-events-auto min-w-[8.25rem] justify-center rounded-full px-4 py-2.5 font-semibold shadow-[0_14px_32px_rgba(99,102,241,0.28)]"
              @click="emit('open', summary.habit.id)"
            >
              {{ actionLabel }}
            </UButton>
          </div>
        </div>

        <div v-if="currentProgress.layout !== 'single-day'" class="mt-2 flex items-center gap-3">
          <div class="min-w-0 flex-1">
            <div
              v-if="currentMarkers.length <= 7"
              class="grid gap-1"
              :style="{ gridTemplateColumns: `repeat(${Math.max(currentMarkers.length, 1)}, minmax(0, 1fr))` }"
              >
                <UTooltip
                  v-for="marker in currentMarkers"
                  :key="marker.key"
                  :text="markerTooltipText(marker)"
                  :delay-duration="0"
                  :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
                >
                  <button
                    v-if="!marker.isFuture && !marker.isInactive"
                    type="button"
                    class="flex h-6 items-center justify-center rounded-sm ring-1 ring-inset text-[10px] font-semibold uppercase tracking-[0.12em] transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : 'ring-default/55']"
                    @click="emit('open', summary.habit.id, marker.key)"
                  >
                    {{ marker.label.slice(0, 1) }}
                  </button>

                  <div
                    v-else
                    class="flex h-6 items-center justify-center rounded-sm ring-1 ring-inset text-[10px] font-semibold uppercase tracking-[0.12em] opacity-60"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : 'ring-default/55']"
                  >
                    {{ marker.label.slice(0, 1) }}
                  </div>
                </UTooltip>
            </div>

            <div
              v-else
              class="grid grid-rows-2 gap-1"
              :style="{ gridTemplateColumns: `repeat(${Math.ceil(currentMarkers.length / 2)}, minmax(0, 1fr))` }"
            >
              <UTooltip
                v-for="marker in currentMarkers"
                :key="marker.key"
                :text="markerTooltipText(marker)"
                :delay-duration="0"
                :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
              >
                <button
                  v-if="!marker.isFuture && !marker.isInactive"
                  type="button"
                  class="h-3.5 rounded-sm transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  :class="[cycleTileClass(marker), marker.isToday ? 'ring-1 ring-primary/60' : '']"
                  @click="emit('open', summary.habit.id, marker.key)"
                />

                <div
                  v-else
                  class="h-3.5 rounded-sm opacity-60"
                  :class="[cycleTileClass(marker), marker.isToday ? 'ring-1 ring-primary/60' : '']"
                />
              </UTooltip>
            </div>
          </div>

          <div
            v-if="showStreak"
            class="shrink-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted"
          >
            <span class="inline-flex items-center gap-1">
              <span aria-hidden="true">🔥</span>
              <span class="tabular-nums">{{ summary.streak }}d</span>
            </span>
          </div>
        </div>

        <HabitHistoryRow
          v-if="showHistoryFooter !== false"
          class="mt-2"
          :items="summary.historyItems"
          :label="summary.historyLabel"
          :count-label="summary.historyCountLabel"
          :period-label="summary.historyPeriodLabel"
          :variant="summary.historyVisual"
          :show-divider="false"
        />
      </div>
    </article>
  </UCard>
</template>

<style scoped>
.habit-card {
  container-type: inline-size;
}

.habit-title {
  font-size: 1rem;
  line-height: 1.2rem;
}

@container (max-width: 430px) {
  .habit-title {
    font-size: 0.97rem;
    line-height: 1.16rem;
  }
}

.habit-title--md {
  font-size: 0.96rem;
  line-height: 1.14rem;
}

.habit-title--sm {
  font-size: 0.91rem;
  line-height: 1.08rem;
}

.habit-title--xs {
  font-size: 0.86rem;
  line-height: 1.02rem;
}
</style>
