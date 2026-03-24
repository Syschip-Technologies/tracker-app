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
  // Status is primarily conveyed via the card surface tint (not rings).
  const baseBorder = 'border-[color:var(--habit-glass-neutral-border)]';
  if (props.summary.sectionKey === 'completed') return `${baseBorder} bg-[var(--habit-glass-success-bg)]`;
  if (props.summary.sectionKey === 'behind') return `${baseBorder} bg-[var(--habit-glass-error-bg)]`;
  if (props.summary.sectionKey === 'in-progress') return `${baseBorder} bg-[var(--habit-glass-neutral-bg)]`;
  // Due-today: keep neutral surface, add a subtle header accent (rendered in template).
  return `${baseBorder} bg-[var(--habit-glass-neutral-bg)]`;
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

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = String(dateKey || '').split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

function cadenceLabelForTooltip(config: NonNullable<typeof props.summary.habit.currentConfig>): string {
  if (config.trackingMode === 'boolean' && config.boolean) {
    const unit = config.boolean.unit || 'day';
    const interval = config.boolean.interval || 1;
    if (unit === 'day' && interval === 1) return 'Daily';
    if (unit === 'week' && interval === 1) return 'Weekly';
    if (unit === 'month' && interval === 1) return 'Monthly';
    return `Every ${interval} ${interval === 1 ? unit : `${unit}s`}`;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const unit = config.measured.cadenceUnit || 'day';
    const interval = config.measured.cadenceInterval || 1;
    if (unit === 'day' && interval === 1) return 'Daily';
    if (unit === 'week' && interval === 1) return 'Weekly';
    if (unit === 'month' && interval === 1) return 'Monthly';
    return `Every ${interval} ${interval === 1 ? unit : `${unit}s`}`;
  }

  return 'Cadence';
}

const weekdayLabelFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayDateTooltipFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });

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
    fill: 1,
    overFill: 0,
    isToday: true,
    isFuture: false
  }];
});

const currentRangeShort = computed(() => {
  const markers = currentMarkers.value;
  if (!markers.length) return '';
  const startKey = markers[0]?.key;
  const endKey = markers[markers.length - 1]?.key;
  if (!startKey || !endKey) return '';

  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  const endMonth = monthShortFormatter.format(end);
  const startDay = start.getDate();
  const endDay = end.getDate();

  if (sameMonth) return `${startDay}-${endDay} ${endMonth}`;

  const startMonth = monthShortFormatter.format(start);
  return `${startDay} ${startMonth}-${endDay} ${endMonth}`;
});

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
        return { primary: 'Violated', secondary: null };
      }
      if (props.summary.sectionKey === 'completed') {
        return { primary: 'Clear', secondary: null };
      }
      return { primary: 'Open', secondary: null };
    }

    return {
      primary: props.summary.sectionKey === 'completed' ? 'Done' : 'Not Done',
      secondary: null
    };
  }

  return {
    primary: currentProgress.value.ring.centerText || props.summary.statusLabel,
    secondary: currentProgress.value.ring.centerHint || null
  };
});

const centerPrimaryParts = computed(() => {
  const rawPrimary = String(centerDisplay.value.primary ?? '').trim();
  const rawHint = String(centerDisplay.value.secondary ?? '').trim();

  // If the ring provides a compact "actual/" + "requiredUnit" split, render it as "actual /requiredUnit".
  const slashIndex = rawPrimary.indexOf('/');
  if (slashIndex !== -1) {
    const main = rawPrimary.slice(0, slashIndex).trim();
    const afterSlash = rawPrimary.slice(slashIndex + 1).trim();
    const denomValue = afterSlash || rawHint;
    return {
      main,
      denom: denomValue ? `/${denomValue}` : null
    };
  }

  // Required-less measured values sometimes come with a hint (e.g. "20" + "m") which should stay inline.
  if (rawHint) {
    return { main: `${rawPrimary}${rawHint}`, denom: null as string | null };
  }

  return { main: rawPrimary, denom: null as string | null };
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
        : 'var(--ui-border)';

  const fillColor = `color-mix(in srgb, ${accent} 34%, transparent)`;
  const edgeColor = `color-mix(in srgb, ${accent} 62%, transparent)`;
  const isPartial = heightPercent > 0 && heightPercent < 100;

  return {
    height: `${heightPercent}%`,
    // A subtle highlight band at the top edge makes partial fills read as a "liquid level".
    backgroundImage: `linear-gradient(180deg, ${edgeColor} 0%, ${fillColor} 18%, color-mix(in srgb, ${accent} 40%, transparent) 100%)`,
    borderTop: isPartial ? `1px solid ${edgeColor}` : '0px',
    boxShadow: isPartial ? `0 -10px 20px -18px ${edgeColor}` : 'none'
  } as const;
});

const titleTooltip = computed(() => {
  const config = props.summary.habit.currentConfig;
  if (!config) return null;

  const direction = normalizeDirection(config.direction);
  const prefix = direction === 'at-most' ? 'At most' : 'At least';
  const cadence = cadenceLabelForTooltip(config);

  const goal = (() => {
    if (config.trackingMode === 'boolean' && config.boolean) {
      const count = config.boolean.count || 1;
      if (config.boolean.oncePerDay && count === 1) return `${prefix} once`;
      return `${prefix} ${count}`;
    }

    if (config.trackingMode === 'measured' && config.measured) {
      const measured = config.measured;
      if (measured.category === 'time') {
        const value = measured.goalValue ?? 0;
        const unit = measured.goalUnit || measured.unit || measured.timeFormat || 'time';
        return `${prefix} ${value} ${String(unit).toLowerCase()}`;
      }
      if (measured.category === 'count') {
        const value = measured.everyCount ?? measured.goalValue ?? 0;
        const unit = measured.countLabelPlural || measured.countLabelSingular || measured.unit || '';
        return `${prefix} ${value}${unit ? ` ${unit}` : ''}`;
      }
      const unit = measured.goalUnit || measured.unit || '';
      return `${prefix} ${measured.goalValue ?? 0}${unit ? ` ${unit}` : ''}`;
    }

    return null;
  })();

  const description = (props.summary.description || '').trim() || null;
  if (!goal && !description) return null;
  return {
    goal: goal ? `Goal: ${cadence} · ${goal}` : cadence ? `Goal: ${cadence}` : null,
    description
  };
});

const markerTooltipText = (marker: HabitPeriodMarker) => {
  if (marker.tooltip) return marker.tooltip;
  return marker.dateLabel || marker.label;
};

const tileTooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[22rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

function markerTooltipTitle(marker: HabitPeriodMarker) {
  try {
    return dayDateTooltipFormatter.format(parseDateKey(marker.key));
  } catch {
    return marker.dateLabel || marker.label;
  }
}

function markerTooltipDetail(marker: HabitPeriodMarker) {
  return marker.tooltip || marker.dateLabel || '';
}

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
    return 'bg-[color-mix(in srgb,var(--ui-border) 14%,transparent)] text-muted';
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
      root: `relative aspect-[10/11] overflow-hidden rounded-[1.25rem] border shadow-sm ${cardClass}`,
      body: 'p-0',
    }"
  >
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 z-0 opacity-100"
      :style="cardFillStyle"
    />

    <article class="habit-card relative z-10 flex h-full flex-col">
      <header class="flex items-center justify-between gap-3 px-[0.4rem] pb-1.5 pt-[0.4rem]">
        <div class="flex min-w-0 items-center gap-3">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-2xl">
            <UIcon :name="summary.iconName" class="size-5 text-primary" />
          </div>

          <UTooltip
            v-if="titleTooltip"
            :delay-duration="0"
            :content="{ side: 'bottom', align: 'start', sideOffset: 8 }"
            :ui="{ content: 'max-w-[min(22rem,calc(100vw-2rem))] whitespace-normal break-words rounded-lg px-3 py-2' }"
          >
            <template #content>
              <div class="flex flex-col gap-1 text-xs">
                <p v-if="titleTooltip.goal" class="font-medium text-highlighted">
                  {{ titleTooltip.goal }}
                </p>
                <p v-if="titleTooltip.description" class="text-muted">
                  {{ titleTooltip.description }}
                </p>
              </div>
            </template>

            <h2 class="habit-title min-w-0 whitespace-normal font-semibold leading-[1.12] tracking-tight text-highlighted" :class="titleTextClass">
              {{ summary.title }}
            </h2>
          </UTooltip>

          <h2
            v-else
            class="habit-title min-w-0 whitespace-normal font-semibold leading-[1.12] tracking-tight text-highlighted"
            :class="titleTextClass"
          >
            {{ summary.title }}
          </h2>

          <UTooltip
            v-if="summary.sectionKey === 'due-today'"
            text="Due today"
            :delay-duration="0"
            :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
          >
            <span class="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--habit-mark-warning)]">
              <span aria-hidden="true" class="relative inline-flex size-2">
                <span class="absolute inset-0 rounded-full bg-[color-mix(in srgb,var(--journal-yellow-bg) 60%,transparent)]" />
                <span class="absolute inset-0 rounded-full ring-1 ring-inset ring-[color-mix(in srgb,var(--journal-yellow-bg) 88%,transparent)]" />
              </span>
              Due
            </span>
          </UTooltip>
        </div>

        <div class="flex items-center gap-1.5" @click.stop>
          <div
            v-if="showStreak"
            class="shrink-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted"
            aria-label="Streak"
          >
            <span class="inline-flex items-center gap-1">
              <span aria-hidden="true">🔥</span>
              <span class="tabular-nums">{{ summary.streak }}</span>
            </span>
          </div>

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

      <div class="flex flex-1 flex-col px-[0.35rem] pb-[0.35rem]">
        <div class="group/status relative flex flex-1 items-center justify-center py-2">
          <div class="center-label text-center transition duration-220 ease-out group-hover/status:opacity-0 group-hover/status:translate-y-6 group-focus-within/status:opacity-0 group-focus-within/status:translate-y-6">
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
          </div>

          <div class="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition duration-200 ease-out group-hover/status:opacity-100 group-hover/status:translate-y-0 group-focus-within/status:opacity-100">
            <UButton
              color="primary"
              size="sm"
              class="pointer-events-auto size-[4.1rem] justify-center rounded-full px-0 py-0 text-center font-semibold transition duration-200 hover:scale-[1.02] active:scale-[0.98]"
              @click="emit('open', summary.habit.id)"
            >
              <span class="block text-xs leading-[0.95rem]">
                Log
              </span>
              <span class="block text-[10px] font-semibold leading-[0.95rem] opacity-95">
                Today
              </span>
            </UButton>
          </div>
        </div>

        <div v-if="currentProgress.layout !== 'single-day'" class="mt-1">
          <div class="grid grid-cols-[3.6rem_minmax(0,1fr)] items-center gap-3">
            <div class="shrink-0 text-center">
              <p class="text-[11px] font-semibold leading-none text-muted tabular-nums">
                {{ currentRangeShort }}
              </p>
            </div>

            <div class="min-w-0">
              <div
                v-if="currentMarkers.length <= 7"
                class="flex min-w-0 items-center justify-start gap-1"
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
                    class="flex h-8 w-7 items-center justify-center rounded-[0.35rem] ring-1 ring-inset text-[10px] font-semibold uppercase tracking-[0.12em] transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : 'ring-default/55']"
                    @click="emit('open', summary.habit.id, marker.key)"
                  >
                    {{ marker.label.slice(0, 1) }}
                  </button>

                  <div
                    v-else
                    class="flex h-8 w-7 items-center justify-center rounded-[0.35rem] ring-1 ring-inset text-[10px] font-semibold uppercase tracking-[0.12em] opacity-80"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : 'ring-default/55']"
                  >
                    {{ marker.label.slice(0, 1) }}
                  </div>
                </UTooltip>
              </div>

              <div
                v-else
                class="grid min-w-0 grid-rows-2 gap-1"
                :style="{ gridTemplateColumns: `repeat(${Math.ceil(currentMarkers.length / 2)}, minmax(0, 1fr))` }"
              >
                <UTooltip
                  v-for="marker in currentMarkers"
                  :key="marker.key"
                  :delay-duration="0"
                  :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
                  :ui="tileTooltipUi"
                >
                  <template #content>
                    <div class="flex flex-col gap-1 text-xs">
                      <p class="font-medium text-highlighted">
                        {{ markerTooltipTitle(marker) }}
                      </p>
                      <p class="text-muted">
                        {{ markerTooltipDetail(marker) }}
                      </p>
                    </div>
                  </template>

                  <button
                    v-if="!marker.isFuture && !marker.isInactive"
                    type="button"
                    class="h-[1.05rem] w-full rounded-[0.25rem] ring-1 ring-inset ring-default/45 transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : '']"
                    @click="emit('open', summary.habit.id, marker.key)"
                  />

                  <div
                    v-else
                    class="h-[1.05rem] w-full rounded-[0.25rem] ring-1 ring-inset ring-default/45 opacity-80"
                    :class="[cycleTileClass(marker), marker.isToday ? 'ring-primary/60' : '']"
                  />
                </UTooltip>
              </div>
            </div>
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

.center-label {
  animation: habitCenterSlideIn 220ms ease-out both;
}

/* On hover-out, re-run a slide-in-from-top so the label returns in the same direction (downward). */
.group\/status:hover .center-label,
.group\/status:focus-within .center-label {
  animation: none;
}

@keyframes habitCenterSlideIn {
  from {
    transform: translateY(-0.75rem);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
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
