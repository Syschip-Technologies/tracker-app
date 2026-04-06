<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import type { HabitCardSummary, HabitPeriodMarker } from '~/components/habits/habitCardModels';
import { watch } from 'vue';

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
  return 'home-dashboard-card';
});

const cardStyle = computed<Record<string, string>>(() => ({
  '--home-card-accent': 'transparent',
  '--home-card-accent-top-strength': '0%',
  '--home-card-accent-bottom-strength': '0%'
}));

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
const selectedHistoryKey = ref<string | null>(null);

const titleTextClass = computed(() => {
  const length = props.summary.title.trim().length;
  if (length >= 38) return 'habit-title--xs';
  if (length >= 30) return 'habit-title--sm';
  if (length >= 22) return 'habit-title--md';
  return '';
});

watch(
  () => `${props.summary.habit.id}:${props.summary.historyItems.map((item) => item.key).join('|')}`,
  () => {
    selectedHistoryKey.value = null;
  }
);

const defaultHistoryKey = computed(() => {
  for (let index = props.summary.historyItems.length - 1; index >= 0; index -= 1) {
    const item = props.summary.historyItems[index];
    if (!item || item.isInactive) continue;
    return item.key;
  }
  return null;
});

const resolvedHistoryKey = computed(() => selectedHistoryKey.value ?? defaultHistoryKey.value);

const activeHistoryItem = computed(() => (
  resolvedHistoryKey.value
    ? props.summary.historyItems.find((item) => item.key === resolvedHistoryKey.value) ?? null
    : null
));

const activeProgress = computed(() => activeHistoryItem.value?.progress ?? props.summary.progress);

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
const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });

function formatUpperMonthShort(date: Date): string {
  return monthShortFormatter.format(date).toUpperCase();
}

const currentMarkers = computed<HabitPeriodMarker[]>(() => {
  if (activeProgress.value.layout !== 'single-day') return activeProgress.value.markers;

  const key = activeHistoryItem.value?.key
    ?? props.summary.historyItems.find((item) => item.isCurrent)?.key
    ?? '';
  const now = key ? parseDateKey(key) : new Date();
  const weekday = weekdayLabelFormatter.format(now).slice(0, 2);
  return [{
    key: key || 'current',
    label: weekday,
    dateLabel: activeProgress.value.rangeLabel,
    tooltip: activeProgress.value.summaryLabel,
    tone: activeProgress.value.ring.tone,
    fill: 1,
    overFill: 0,
    isToday: !activeHistoryItem.value || !!activeHistoryItem.value.isCurrent,
    isFuture: false
  }];
});

const activeSingleDayLabel = computed(() => {
  const key = currentMarkers.value[0]?.key;
  if (!key || key === 'current') return '';
  const date = parseDateKey(key);
  return `${date.getDate()}/${date.getMonth() + 1}`;
});

const activeSingleDayIsCurrent = computed(() => {
  if (activeHistoryItem.value) return !!activeHistoryItem.value.isCurrent;
  return true;
});

const activeReferenceDateKey = computed(() => {
  const selectedKey = activeHistoryItem.value?.key;
  if (!selectedKey) {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  }
  if (selectedKey.startsWith('current:')) {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  }
  if (selectedKey.includes(':')) {
    const [, end] = selectedKey.split(':');
    return end || selectedKey;
  }
  return selectedKey;
});

const actionDateIsToday = computed(() => {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return activeReferenceDateKey.value === todayKey;
});

const actionDateLabel = computed(() => {
  if (actionDateIsToday.value) return 'Today';
  const date = parseDateKey(activeReferenceDateKey.value);
  return `${date.getDate()} ${formatUpperMonthShort(date)}`;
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
  const endMonth = formatUpperMonthShort(end);
  const startDay = start.getDate();
  const endDay = end.getDate();

  if (sameMonth) return `${startDay}-${endDay} ${endMonth}`;

  const startMonth = formatUpperMonthShort(start);
  return `${startDay} ${startMonth} -\n${endDay} ${endMonth}`;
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
      if (activeProgress.value.ring.isOverLimit || activeProgress.value.ring.tone === 'error') {
        return { primary: 'Violated', secondary: null, compact: true };
      }
      if (activeProgress.value.ring.tone === 'success') {
        return { primary: 'Clear', secondary: null, compact: true };
      }
      return { primary: 'Open', secondary: null, compact: true };
    }

    if (activeProgress.value.ring.tone === 'success') {
      return { primary: 'Done', secondary: null, compact: true };
    }
    if (activeHistoryItem.value && activeProgress.value.ring.tone === 'error') {
      return { primary: 'Missed', secondary: null, compact: true };
    }
    return { primary: 'Pending', secondary: null, compact: true };
  }

  return {
    primary: activeProgress.value.ring.centerText || props.summary.statusLabel,
    secondary: activeProgress.value.ring.centerHint || null,
    compact: false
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
  return 'text-highlighted';
});

const centerToneStyle = computed(() => {
  const ring = activeProgress.value.ring;
  let tone = ring.textTone || ring.tone;

  if (
    props.summary.sectionKey === 'due-today'
    && !ring.textTone
    && ring.tone === 'warning'
    && (ring.ratio || 0) <= 0
    && (ring.overRatio || 0) <= 0
  ) {
    tone = 'neutral';
  }

  if (tone === 'success') {
    return {
      color: 'light-dark(color-mix(in srgb, var(--color-green-800) 88%, black), var(--habit-mark-success))'
    } as const;
  }

  if (tone === 'warning') {
    return {
      color: 'light-dark(color-mix(in srgb, var(--color-yellow-700) 72%, var(--color-orange-800)), var(--habit-mark-warning))'
    } as const;
  }

  if (tone === 'error') {
    return {
      color: 'light-dark(color-mix(in srgb, var(--color-red-700) 90%, black), var(--habit-mark-error))'
    } as const;
  }

  return undefined;
});

const centerIsLabelOnly = computed(() => !!centerDisplay.value.compact);

const CARD_FILL_ARC_PATH = 'M0 10 Q50 3.2 100 10';
const CARD_FILL_SHAPE_PATH = `${CARD_FILL_ARC_PATH} L100 100 L0 100 Z`;
const CARD_FILL_FULL_PATH = 'M0 0 H100 V100 H0 Z';
const fillDirection = computed(() => normalizeDirection(props.summary.habit.currentConfig?.direction));

const cardFillRatio = computed(() => {
  const ring = activeProgress.value.ring;
  const ratio = Math.max(ring.ratio || 0, ring.overRatio || 0, 0);
  return Math.max(0, Math.min(1, ratio));
});

const cardFillIsFull = computed(() => {
  const ring = activeProgress.value.ring;
  if (ring.tone === 'success' && fillDirection.value !== 'at-most') {
    return true;
  }
  return cardFillRatio.value >= 0.999;
});

const cardFillStyle = computed(() => {
  const tone = activeProgress.value.ring.tone;
  const heightPercent = Math.round(cardFillRatio.value * 100);

  if (heightPercent <= 0) {
    return { height: '0%' } as const;
  }

  const byTheme = (light: string, dark: string) => `light-dark(${light}, ${dark})`;
  const accentFill = tone === 'success'
    ? byTheme(
        'color-mix(in srgb, var(--habit-fill-success-edge) 20%, var(--home-panel-bg))',
        'color-mix(in srgb, var(--habit-fill-success-edge) 14%, var(--home-panel-bg))'
      )
    : tone === 'warning'
      ? byTheme(
          'color-mix(in srgb, var(--habit-fill-warning-edge) 18%, var(--home-panel-bg))',
          'color-mix(in srgb, var(--habit-fill-warning-edge) 13%, var(--home-panel-bg))'
        )
      : tone === 'error'
        ? byTheme(
            'color-mix(in srgb, var(--habit-fill-error-edge) 16%, var(--home-panel-bg))',
            'color-mix(in srgb, var(--habit-fill-error-edge) 12%, var(--home-panel-bg))'
          )
        : byTheme(
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 10%, var(--home-panel-bg))',
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 8%, var(--home-panel-bg))'
          );
  const isFullFill = cardFillIsFull.value;
  return {
    height: isFullFill ? '100%' : `${heightPercent}%`,
    borderTopLeftRadius: isFullFill ? '0' : '0.5rem',
    borderTopRightRadius: isFullFill ? '0' : '0.5rem'
  } as const;
});

const cardFillSvgFill = computed(() => {
  const tone = activeProgress.value.ring.tone;
  const byTheme = (light: string, dark: string) => `light-dark(${light}, ${dark})`;
  return tone === 'success'
    ? byTheme(
        'color-mix(in srgb, var(--habit-fill-success-edge) 20%, var(--home-panel-bg))',
        'color-mix(in srgb, var(--habit-fill-success-edge) 14%, var(--home-panel-bg))'
      )
    : tone === 'warning'
      ? byTheme(
          'color-mix(in srgb, var(--habit-fill-warning-edge) 18%, var(--home-panel-bg))',
          'color-mix(in srgb, var(--habit-fill-warning-edge) 13%, var(--home-panel-bg))'
        )
      : tone === 'error'
        ? byTheme(
            'color-mix(in srgb, var(--habit-fill-error-edge) 16%, var(--home-panel-bg))',
            'color-mix(in srgb, var(--habit-fill-error-edge) 12%, var(--home-panel-bg))'
          )
        : byTheme(
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 10%, var(--home-panel-bg))',
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 8%, var(--home-panel-bg))'
          );
});

const showTopStatusBorder = computed(() => (
  !!topStatusBorderClass.value && (!activeHistoryItem.value || !!activeHistoryItem.value.isCurrent)
));

const topStatusBorderClass = computed(() => {
  const tone = props.summary.sectionTone;
  if (tone === 'success') return 'bg-[color:var(--habit-glass-success-bg)]';
  if (tone === 'warning') return 'bg-[color:var(--habit-count-warning-bg)]';
  if (tone === 'error') return 'bg-[color:var(--habit-count-error-bg)]';
  return '';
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

const tileTooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[22rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

function markerTooltipTitle(marker: HabitPeriodMarker) {
  try {
    // Force "25 Mar" ordering regardless of locale default.
    const d = parseDateKey(marker.key);
    return `${d.getDate()} ${monthShortFormatter.format(d)}`;
  } catch {
    return marker.dateLabel || marker.label;
  }
}

function markerTooltipDetail(marker: HabitPeriodMarker) {
  return marker.tooltip || '';
}

const cycleTileClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) return 'text-muted';
  const noProgressUnmet = (marker.tone === 'warning' || marker.tone === 'error') && marker.fill <= 0 && marker.overFill <= 0;
  if (noProgressUnmet) return 'text-muted';
  if (marker.tone === 'success') return 'text-[var(--habit-mark-success)]';
  if (marker.tone === 'warning') return 'text-[var(--habit-mark-warning)]';
  if (marker.tone === 'error') return 'text-[var(--habit-mark-error)]';
  return 'text-muted';
};

const cycleTileFrameClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) {
    return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_22%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_82%,var(--ui-bg))]';
  }

  const noProgressUnmet = (marker.tone === 'warning' || marker.tone === 'error') && marker.fill <= 0 && marker.overFill <= 0;
  if (noProgressUnmet || marker.tone === 'neutral') {
    return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_28%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_74%,transparent)]';
  }

  return 'border-[color:color-mix(in_srgb,var(--ui-border)_84%,transparent)] bg-transparent';
};

const cycleTileTodayClass = (marker: HabitPeriodMarker) => (
  marker.isToday ? 'border-primary/70' : ''
);

function selectHistory(key: string) {
  selectedHistoryKey.value = selectedHistoryKey.value === key ? null : key;
}

function openActiveDate() {
  emit('open', props.summary.habit.id, activeReferenceDateKey.value);
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(value, 1));
}

const isPassiveSuccessTile = (marker: HabitPeriodMarker) => (
  marker.tone === 'success' && marker.fill <= 0 && marker.overFill <= 0
);

const cycleTileFillClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'bg-[color:var(--habit-state-success-fill)]';
  if (marker.tone === 'warning') return 'bg-[color:var(--habit-state-warning-fill)]';
  if (marker.tone === 'error') return 'bg-[color:var(--habit-state-error-fill)]';
  return 'bg-transparent';
};

const cycleTileFillStyle = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) return { height: '0%' };
  const visibleFill = marker.tone === 'success'
    ? Math.max(marker.fill, marker.overFill, 0.22)
    // Never synthesize fill for unmet (warning/error) when progress is 0.
    : Math.max(marker.fill, marker.overFill, 0);
  const pct = Math.round(clamp01(visibleFill) * 100);
  return pct <= 0 ? { height: '0%' } : { height: `${pct}%` };
};

const activeSingleDayChipClass = computed(() => {
  const tone = activeProgress.value.ring.tone;

  if (tone === 'success') {
    return 'border-[color:var(--habit-state-success-border)] bg-[color:var(--habit-state-success-fill)] text-[var(--habit-mark-success)]';
  }

  if (tone === 'warning') {
    return 'border-[color:var(--habit-state-warning-border)] bg-[color:var(--habit-state-warning-fill)] text-[var(--habit-mark-warning)]';
  }

  if (tone === 'error') {
    return 'border-[color:var(--habit-state-error-border)] bg-[color:var(--habit-state-error-fill)] text-[var(--habit-mark-error)]';
  }

  return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_28%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_74%,transparent)] text-muted';
});

</script>

<template>
  <UCard
    :style="cardStyle"
    :ui="{
      root: `relative overflow-hidden rounded-md border border-transparent ${cardClass} ring-0 shadow-none`,
      body: 'p-0 -m-1',
    }"
  >
    <UTooltip
      v-if="showTopStatusBorder"
      :text="summary.sectionLabel"
      :delay-duration="0"
      :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
    >
      <div
        aria-hidden="true"
        class="absolute inset-x-0 top-0 z-20 h-[2px] rounded-t-md"
        :class="topStatusBorderClass"
      />
    </UTooltip>

    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden opacity-100"
      :style="cardFillStyle"
    >
      <svg
        class="block h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <path
          :d="cardFillIsFull ? CARD_FILL_FULL_PATH : CARD_FILL_SHAPE_PATH"
          :fill="cardFillSvgFill"
        />
      </svg>
    </div>

	    <article class="habit-card relative z-10 flex h-full min-h-[14.5rem] flex-col">
		      <header class="relative flex min-h-11 items-center justify-between gap-3 px-[0.65rem] pb-0.5 pt-[0.55rem]">
		        <div class="flex min-w-0 items-center gap-3">
		          <div class="flex size-8 shrink-0 items-center justify-center">
		            <UIcon :name="summary.iconName" class="size-[1.15rem] text-toned" />
		          </div>

          <div class="flex min-w-0 items-center gap-4">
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

              <h2 class="habit-title min-w-0 flex-1 truncate whitespace-nowrap font-semibold leading-[1.08] tracking-[0.01em] text-highlighted" :class="titleTextClass">
                {{ summary.title }}
              </h2>
            </UTooltip>

            <h2
              v-else
              class="habit-title min-w-0 flex-1 truncate whitespace-nowrap font-semibold leading-[1.08] tracking-[0.01em] text-highlighted"
              :class="titleTextClass"
            >
              {{ summary.title }}
            </h2>
	          </div>
	        </div>
	
		        <div class="absolute right-[0.4rem] top-1/2 flex -translate-y-1/2 items-center justify-end gap-1.5" @click.stop>
	          <div
	            v-if="showStreak"
	            class="flex"
	            aria-label="Streak"
	          >
            <span class="inline-flex items-center gap-0.5 text-[var(--habit-mark-warning)]">
              <UIcon name="solar:flame-bold-duotone" class="size-5 text-orange-400" />
              <span class="text-[0.98rem] font-semibold leading-none tabular-nums text-highlighted">{{ summary.streak }}</span>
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
              :loading="deleting"
              :disabled="deleting"
            />
          </UDropdownMenu>
        </div>
      </header>

      <div class="flex flex-1 flex-col px-[0.35rem] pb-[0.35rem]">
	        <div class="relative flex flex-1 items-center justify-center py-2 -translate-y-0.5">
	          <div class="group/status relative inline-flex items-center justify-center px-6 py-5">
	            <div class="center-label text-center transition duration-350 ease-out group-hover/status:opacity-0 group-hover/status:translate-y-7 group-focus-within/status:opacity-0 group-focus-within/status:translate-y-7">
	              <div class="inline-flex items-end justify-center gap-1">
	                <span
	                  class="max-w-full whitespace-pre-line font-semibold leading-none"
	                  :class="[
	                    centerToneClass,
	                    centerIsLabelOnly
	                      ? 'text-[1.18rem] uppercase tracking-[0.16em]'
	                      : 'text-[2.15rem] tracking-tight'
	                  ]"
                    :style="centerToneStyle"
	                >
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
	
	            <div class="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition duration-350 ease-out group-hover/status:opacity-100 group-hover/status:translate-y-0 group-focus-within/status:opacity-100">
	              <UButton
	                color="primary"
	                size="sm"
	                class="pointer-events-auto flex size-[4.35rem] flex-col items-center justify-center gap-1 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_92%,black_6%)] p-1 text-center font-semibold text-primary-foreground shadow-[0_10px_24px_color-mix(in_srgb,var(--ui-primary)_20%,transparent)] transition duration-200 hover:scale-[1.02] hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_42%,black_10%)] active:scale-[0.98] dark:bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,black_34%)] dark:hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_74%,black_30%)]"
	                @click="openActiveDate"
	              >
	                <span class="block text-[0.95rem] leading-none">
	                  Log
	                </span>
	                <span class="block text-[11px] font-semibold leading-none opacity-95 tabular-nums">
	                  {{ actionDateLabel }}
	                </span>
	              </UButton>
	            </div>
	          </div>
	        </div>

        <div v-if="activeProgress.layout === 'single-day'" class="flex justify-center py-2">
          <button
            type="button"
            class="inline-flex h-8 min-w-[3.55rem] items-center justify-center overflow-hidden rounded-[0.45rem] border border-[color:color-mix(in_srgb,var(--ui-border)_84%,transparent)] px-3 text-[11px] font-semibold leading-none tabular-nums transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="[activeSingleDayChipClass, activeSingleDayIsCurrent ? 'border-primary/50' : '']"
            @click="openActiveDate"
          >
            {{ activeSingleDayLabel }}
          </button>
        </div>

        <div v-else class="py-2">
          <div class="grid grid-cols-[3.6rem_minmax(0,1fr)] items-center gap-3">
            <div class="shrink-0 text-center">
              <p class="whitespace-pre-line text-[11px] font-semibold leading-[1.15] text-muted tabular-nums">
                {{ currentRangeShort }}
              </p>
            </div>

            <div class="min-w-0">
              <div
                v-if="currentMarkers.length <= 7"
                class="grid min-w-0 gap-0.5"
                :style="{ gridTemplateColumns: `repeat(${Math.max(currentMarkers.length, 1)}, minmax(0, 1fr))` }"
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
                      <p v-if="markerTooltipDetail(marker)" class="text-muted">
                        {{ markerTooltipDetail(marker) }}
                      </p>
                    </div>
                  </template>

                  <button
                    v-if="!marker.isFuture && !marker.isInactive"
                    type="button"
                    class="relative flex h-8 w-full items-center justify-center overflow-hidden rounded-[0.35rem] text-[10px] font-semibold uppercase tracking-[0.12em] transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    :class="cycleTileClass(marker)"
                    @click="emit('open', summary.habit.id, marker.key)"
                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.35rem] border"
                      :class="[cycleTileFrameClass(marker), cycleTileTodayClass(marker)]"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.35rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <span class="relative z-10">{{ marker.label.slice(0, 1) }}</span>
                  </button>

	                  <div
	                    v-else
	                    class="relative flex h-8 w-full items-center justify-center overflow-hidden rounded-[0.35rem] text-[10px] font-semibold uppercase tracking-[0.12em] opacity-80"
	                    :class="cycleTileClass(marker)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.35rem] border"
                      :class="[cycleTileFrameClass(marker), cycleTileTodayClass(marker)]"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.35rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <span class="relative z-10">{{ marker.label.slice(0, 1) }}</span>
                  </div>
                </UTooltip>
            </div>

              <div
                v-else
                class="grid min-w-0 grid-rows-2 gap-0.5"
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
	                    class="relative h-[1.05rem] w-full overflow-hidden rounded-[0.25rem] transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
	                    :class="cycleTileClass(marker)"
	                    @click="emit('open', summary.habit.id, marker.key)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.25rem] border"
                      :class="[cycleTileFrameClass(marker), cycleTileTodayClass(marker)]"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.25rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                  </button>

	                  <div
	                    v-else
	                    class="relative h-[1.05rem] w-full overflow-hidden rounded-[0.25rem] opacity-80"
	                    :class="cycleTileClass(marker)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.25rem] border"
                      :class="[cycleTileFrameClass(marker), cycleTileTodayClass(marker)]"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.25rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                  </div>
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
          :selected-key="resolvedHistoryKey ?? undefined"
          :variant="summary.historyVisual"
          interactive
          :show-divider="false"
          @select="selectHistory"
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
  animation: habitCenterSlideIn 350ms ease-out both;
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
  font-size: 1.2rem;
  line-height: 1.34rem;
}

@container (max-width: 430px) {
  .habit-title {
    font-size: 1.08rem;
    line-height: 1.24rem;
  }
}

.habit-title--md {
  font-size: 1.08rem;
  line-height: 1.22rem;
}

.habit-title--sm {
  font-size: 1rem;
  line-height: 1.16rem;
}

.habit-title--xs {
  font-size: 0.94rem;
  line-height: 1.12rem;
}
</style>
