<!--
  Invariants:
  Left/right arrows on a focused card browse active periods; the handler ignores modifier keys and events from inputs/selects/contenteditable/menus/listboxes/dialogs, adds no primary outline, and is off for examples.
  Compact History label beside dots/bars; no separate date/navigation header.
  Seven-period window anchored by period key, shifted only enough to reveal a selection crossing an edge (utils/habitHistoryNavigation.ts, HabitHistoryRow.vue). After an older batch loads, the adjacent older period is selected; an inactive selection is cleared. Earlier history loads on demand with retry feedback and never beyond the habit's lifetime.
-->
<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { DropdownMenuItem } from '@nuxt/ui';
import type { HabitCardSummary, HabitPeriodMarker } from '~/components/habits/habitCardModels';
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText';
import { formatHabitPeriodLabel } from '~/utils/habitPeriodDateDisplay';
import { HABIT_RESOLUTION_FILL_MS, type HabitResolutionMotion } from '~/types/habitMotion';
import { adjacentHabitHistoryKey } from '~/utils/habitHistoryNavigation';

const props = defineProps<{
  summary: HabitCardSummary;
  showHistoryFooter?: boolean;
  showStreakPill?: boolean;
  usePartialFill?: boolean;
  deleting?: boolean;
  archiving?: boolean;
  example?: boolean;
  resolutionMotion?: HabitResolutionMotion;
  historyLoading?: boolean;
  historyError?: string | null;
}>();

const emit = defineEmits<{
  open: [habitId: string, dateKey?: string];
  chart: [habitId: string];
  edit: [habitId: string];
  delete: [habitId: string];
  archive: [habitId: string];
  clearExample: [];
  resolutionFinished: [token: number];
  loadOlder: [habitId: string];
}>();

const cardClass = computed(() => {
  return 'home-dashboard-card';
});

const cardStyle = computed<Record<string, string>>(() => ({
  '--home-card-accent': 'transparent',
  '--home-card-accent-top-strength': '0%',
  '--home-card-accent-bottom-strength': '0%'
}));

const menuItems = computed<DropdownMenuItem[][]>(() => {
  if (props.example) {
    return [[
      { label: 'Chart', icon: 'i-lucide-bar-chart-3', disabled: true },
      { label: 'Edit', icon: 'i-lucide-pencil', disabled: true },
      { label: 'Hide Example', icon: 'i-lucide-x', onSelect: () => emit('clearExample') }
    ]];
  }
  return [
    [
      { label: 'Chart', icon: 'i-lucide-bar-chart-3', onSelect: () => emit('chart', props.summary.habit.id) },
      { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => emit('edit', props.summary.habit.id) }
    ],
    [
      { label: 'Archive', icon: 'i-lucide-archive', disabled: !!props.archiving, onSelect: () => emit('archive', props.summary.habit.id) },
      {
        label: 'Delete',
        icon: 'i-lucide-trash-2',
        color: 'error',
        disabled: !!props.deleting,
        onSelect: () => emit('delete', props.summary.habit.id)
      }
    ]
  ];
});

const menuContent = {
  side: 'bottom',
  align: 'end',
  sideOffset: 8,
  style: {
    width: 'max-content',
    maxWidth: 'calc(100vw - 2rem)'
  }
} as const;

const menuUi = {
  content: 'w-max min-w-0 px-1.5',
  viewport: 'w-max min-w-0',
  item: 'w-full whitespace-nowrap',
  itemWrapper: 'min-w-0 flex-1',
  itemLabel: 'whitespace-nowrap'
} as const;

const menuButtonUi = {
  base: 'justify-center p-0',
  leadingIcon: 'mx-auto'
} as const;

const hasMounted = ref(false);
const showStreak = computed(() => hasMounted.value && props.showStreakPill !== false && props.summary.streak > 0);
const selectedHistoryKey = ref<string | null>(null);
const pendingOlderKey = ref<string | null>(null);
const headerEl = ref<HTMLElement | null>(null);
const headerTitleSlotEl = ref<HTMLElement | null>(null);
const headerTitleMeasureEl = ref<HTMLElement | null>(null);
const headerTwoRows = ref(false);
let headerResizeObserver: ResizeObserver | null = null;

onMounted(() => {
  hasMounted.value = true;
  queueHeaderLayoutMeasure();

  if (typeof ResizeObserver !== 'undefined' && headerEl.value) {
    headerResizeObserver = new ResizeObserver(() => queueHeaderLayoutMeasure());
    headerResizeObserver.observe(headerEl.value);
  }
});

onBeforeUnmount(() => {
  headerResizeObserver?.disconnect();
  headerResizeObserver = null;
});

const titleTextClass = computed(() => {
  const length = props.summary.title.trim().length;
  if (length >= 38) return 'habit-title--xs';
  if (length >= 30) return 'habit-title--sm';
  if (length >= 22) return 'habit-title--md';
  return '';
});

const headerClass = computed(() => (
  headerTwoRows.value ? 'habit-card-header habit-card-header--two-row' : 'habit-card-header'
));

const headerActionsClass = computed(() => (
  showStreak.value ? 'habit-card-header__actions--with-streak' : 'habit-card-header__actions--menu-only'
));

const centerWellClass = computed(() => (
  headerTwoRows.value
    ? 'py-1.5 translate-y-0'
    : 'py-2 -translate-y-0.5'
));

function queueHeaderLayoutMeasure() {
  if (typeof window === 'undefined') return;
  void nextTick(() => {
    window.requestAnimationFrame(updateHeaderLayout);
  });
}

function updateHeaderLayout() {
  const titleSlot = headerTitleSlotEl.value;
  const titleMeasure = headerTitleMeasureEl.value;
  if (!headerEl.value || !titleSlot || !titleMeasure) return;

  const titleSafetyBuffer = 2;
  const oneLineTitleFits = titleMeasure.scrollWidth <= titleSlot.clientWidth - titleSafetyBuffer;
  const shouldUseTwoRows = !oneLineTitleFits;

  if (headerTwoRows.value !== shouldUseTwoRows) {
    headerTwoRows.value = shouldUseTwoRows;
  }
}

watch(
  [() => props.summary.habit.id, () => props.summary.historyItems, () => props.historyLoading],
  ([habitId, items, loading], [previousHabitId]) => {
    if (habitId !== previousHabitId) {
      selectedHistoryKey.value = null;
      pendingOlderKey.value = null;
      return;
    }
    if (selectedHistoryKey.value && !items.some(item => item.key === selectedHistoryKey.value && !item.isInactive)) {
      selectedHistoryKey.value = null;
    }
    if (!loading && pendingOlderKey.value && pendingOlderKey.value === resolvedHistoryKey.value) {
      const olderKey = adjacentHabitHistoryKey(items, resolvedHistoryKey.value, -1);
      if (olderKey) {
        selectedHistoryKey.value = olderKey;
        pendingOlderKey.value = null;
      }
    }
    if (!loading) pendingOlderKey.value = null;
  }
);

watch(
  [() => props.summary.title, () => props.summary.sectionKey, showStreak, titleTextClass],
  () => queueHeaderLayoutMeasure(),
  { flush: 'post' }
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
const activeConfig = computed(() => activeHistoryItem.value?.config ?? props.summary.habit.currentConfig);

const normalizeDirection = (direction: unknown): 'at-least' | 'at-most' => {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
};

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = String(dateKey || '').split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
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
    actualLabel: activeHistoryItem.value?.actualLabel ?? activeProgress.value.ring.centerText ?? '—',
    goalLabel: activeHistoryItem.value?.goalLabel ?? null,
    hasReport: activeHistoryItem.value?.hasReports ?? props.summary.hasCurrentPeriodEntries,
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

  return formatHabitPeriodLabel(startKey, endKey, { uppercaseMonth: true, multiline: true });
});

const centerDisplay = computed(() => {
  const config = activeConfig.value;
  const direction = normalizeDirection(config?.direction);
  const singleCheck = Boolean(
    config?.trackingMode === 'boolean'
    && config.boolean?.oncePerDay
    && (config.boolean.count || 1) === 1
  );

  if (singleCheck) {
    if (direction === 'at-most') {
      if (activeProgress.value.ring.isOverLimit || activeProgress.value.ring.tone === 'error') {
        return { primary: 'Not avoided', secondary: null, compact: true };
      }
      if (activeProgress.value.ring.tone === 'success') {
        return { primary: 'Clear', secondary: null, compact: true };
      }
      return { primary: '-', secondary: null, compact: true };
    }

    if (activeProgress.value.ring.tone === 'success') {
      return { primary: 'Done', secondary: null, compact: true };
    }
    if (activeHistoryItem.value && activeProgress.value.ring.tone === 'error') {
      return { primary: 'Missed', secondary: null, compact: true };
    }
    return { primary: '-', secondary: null, compact: true };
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
    return 'text-[var(--habit-center-success)]';
  }

  if (tone === 'warning') {
    return 'text-[var(--habit-center-warning)]';
  }

  if (tone === 'error') {
    return 'text-[var(--habit-center-error)]';
  }

  return 'text-highlighted';
});

const centerIsLabelOnly = computed(() => !!centerDisplay.value.compact);

const CARD_FILL_ARC_PATH = 'M0 10 Q50 3.2 100 10';
const CARD_FILL_SHAPE_PATH = `${CARD_FILL_ARC_PATH} L100 100 L0 100 Z`;
const CARD_FILL_FULL_PATH = 'M0 0 H100 V100 H0 Z';
const fillDirection = computed(() => normalizeDirection(activeConfig.value?.direction));

const cardFillRatio = computed(() => {
  const ring = activeProgress.value.ring;
  const ratio = Math.max(ring.ratio || 0, ring.overRatio || 0, 0);
  return Math.max(0, Math.min(1, ratio));
});

const activeResolutionMotion = computed(() => {
  const motion = props.resolutionMotion;
  if (!motion) return null;
  const history = activeHistoryItem.value;
  if (history && (motion.dateKey < history.startDate || motion.dateKey > history.endDate)) return null;
  return motion;
});

const cardFillIsFull = computed(() => {
  const ring = activeProgress.value.ring;
  if (ring.tone === 'success' && fillDirection.value !== 'at-most') {
    return true;
  }
  return cardFillRatio.value >= 0.999;
});

const cardFillStyle = computed(() => {
  const heightPercent = Math.round(cardFillRatio.value * 100);
  const motion = activeResolutionMotion.value;
  const animationStyle = motion
    ? {
        '--habit-resolution-fill-from': `${Math.max(0, Math.min(100, motion.fromProgress))}%`,
        '--habit-resolution-fill-to': `${heightPercent}%`,
        '--habit-resolution-fill-duration': `${HABIT_RESOLUTION_FILL_MS}ms`
      }
    : {};

  if (heightPercent <= 0) {
    return { ...animationStyle, height: '0%' } as const;
  }
  const isFullFill = cardFillIsFull.value;
  return {
    ...animationStyle,
    height: isFullFill ? '100%' : `${heightPercent}%`,
    borderTopLeftRadius: isFullFill ? '0' : '0.5rem',
    borderTopRightRadius: isFullFill ? '0' : '0.5rem'
  } as const;
});

function finishResolution(event: AnimationEvent) {
  const motion = activeResolutionMotion.value;
  if (!motion || !event.animationName.startsWith('habitCardResolutionFill') || motion.outcome !== 'progress') return;
  emit('resolutionFinished', motion.token);
}

const cardFillSvgFill = computed(() => {
  const tone = activeProgress.value.ring.tone;
  if (tone === 'success') return 'var(--habit-card-fill-success)';
  if (tone === 'warning') return 'var(--habit-card-fill-warning)';
  if (tone === 'error') return 'var(--habit-card-fill-error)';
  return 'var(--habit-card-fill-neutral)';
});

const showDueTodayIconSignal = computed(() => (
  props.summary.sectionKey === 'due-today'
  && (!activeHistoryItem.value || !!activeHistoryItem.value.isCurrent)
));

const habitIconShellClass = computed(() => (
  showDueTodayIconSignal.value
    ? 'bg-[color:var(--habit-topline-attention-accent)] text-toned shadow-sm'
    : 'bg-[color:var(--home-panel-bg)] text-toned'
));

const titleTooltip = computed(() => {
  const config = activeConfig.value;
  const { goal } = formatHabitGoalTooltip(config);
  const description = (props.summary.description || '').trim() || null;
  if (!goal && !description) return null;
  return {
    goal,
    description
  };
});

const titleTooltipContent = {
  side: 'bottom',
  align: 'center',
  sideOffset: 8
} as const;

const titleTooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[28rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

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
  if (marker.isFuture) return '';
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

const cycleTileLabelClass = (marker: HabitPeriodMarker) => (
  marker.isInactive || marker.isFuture ? 'text-muted' : 'text-default'
);

const cycleTileFrameClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) {
    return 'bg-[color:var(--habit-tile-idle-bg)]';
  }

  const noProgressUnmet = (marker.tone === 'warning' || marker.tone === 'error') && marker.fill <= 0 && marker.overFill <= 0;
  if (noProgressUnmet || marker.tone === 'neutral') {
    return 'bg-[color:var(--habit-tile-muted-bg)]';
  }

  return 'bg-transparent';
};

function selectHistory(key: string) {
  if (!props.summary.historyItems.some(item => item.key === key && !item.isInactive)) return;
  pendingOlderKey.value = null;
  selectedHistoryKey.value = selectedHistoryKey.value === key ? null : key;
}

function moveHistory(direction: -1 | 1) {
  if (props.example) return;
  if (direction === 1) pendingOlderKey.value = null;
  const nextKey = adjacentHabitHistoryKey(props.summary.historyItems, resolvedHistoryKey.value, direction);
  if (nextKey) {
    pendingOlderKey.value = null;
    selectedHistoryKey.value = nextKey;
  } else if (direction === -1 && props.summary.historyHasMore && !props.historyLoading) {
    pendingOlderKey.value = resolvedHistoryKey.value;
    emit('loadOlder', props.summary.habit.id);
  }
}

function onHistoryKeydown(event: KeyboardEvent) {
  if (props.example || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const target = event.target as HTMLElement;
  if (target.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"]')) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).focus({ preventScroll: true });
  moveHistory(event.key === 'ArrowLeft' ? -1 : 1);
}

function openActiveDate() {
  if (props.example) return;
  emit('open', props.summary.habit.id, activeReferenceDateKey.value);
}

function restoreExampleCenterAfterPointer(event: PointerEvent) {
  if (!props.example) return;
  const activeElement = document.activeElement;
  const center = event.currentTarget as HTMLElement;
  if (activeElement instanceof HTMLElement && center.contains(activeElement)) activeElement.blur();
}

function handleHistoryMarkerClick(key: string) {
  if (props.example) {
    selectHistory(key);
    return;
  }
  emit('open', props.summary.habit.id, key);
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(value, 1));
}

const isPassiveSuccessTile = (marker: HabitPeriodMarker) => (
  marker.tone === 'success' && marker.fill <= 0 && marker.overFill <= 0
);

const visibleCycleTileFill = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) return 0;
  return marker.tone === 'success'
    ? Math.max(marker.fill, marker.overFill, 0.22)
    // Never synthesize fill for unmet (warning/error) when progress is 0.
    : Math.max(marker.fill, marker.overFill, 0);
};

const hasPartialCycleTileFill = (marker: HabitPeriodMarker) => {
  if (isPassiveSuccessTile(marker)) return false;
  const visibleFill = clamp01(visibleCycleTileFill(marker));
  return visibleFill > 0 && visibleFill < 1;
};

const cycleTileFillClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'bg-[color:var(--habit-history-fill-success)]';
  if (marker.tone === 'warning') return 'bg-[color:var(--habit-history-fill-warning)]';
  if (marker.tone === 'error') return 'bg-[color:var(--habit-history-fill-error)]';
  return 'bg-transparent';
};

const cycleTileFillStyle = (marker: HabitPeriodMarker) => {
  const pct = Math.round(clamp01(visibleCycleTileFill(marker)) * 100);
  return pct <= 0 ? { height: '0%' } : { height: `${pct}%` };
};

const activeSingleDayChipClass = computed(() => {
  const tone = activeProgress.value.ring.tone;

  if (tone === 'success') {
    return 'bg-[color:var(--habit-state-success-fill)] text-default';
  }

  if (tone === 'warning') {
    return 'bg-[color:var(--habit-state-warning-fill)] text-default';
  }

  if (tone === 'error') {
    return 'bg-[color:var(--habit-state-error-fill)] text-default';
  }

  return 'bg-[color:var(--habit-tile-muted-bg)] text-default';
});

</script>

<template>
  <UCard
    :style="cardStyle"
    :ui="{
      root: `relative overflow-hidden rounded-md border border-transparent ${cardClass} ring-0 shadow-none`,
      body: 'p-0 -m-1 rounded-[inherit]',
    }"
  >
    <HabitResolutionOutline
      v-if="activeResolutionMotion && activeResolutionMotion.outcome !== 'progress'"
      :motion="activeResolutionMotion"
      @finished="emit('resolutionFinished', $event)"
    />
    <div
      :key="activeResolutionMotion?.token ?? 'steady'"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden opacity-100"
      :class="{ 'habit-card-fill--feedback': activeResolutionMotion }"
      :style="cardFillStyle"
      @animationend="finishResolution"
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

	    <article
        class="habit-card relative z-10 flex h-full min-h-[17.5rem] flex-col outline-none"
        :tabindex="example ? undefined : 0"
        :aria-label="`${summary.title}. Use left and right arrow keys to browse periods.`"
        @keydown="onHistoryKeydown"
      >
		      <header ref="headerEl" :class="headerClass">
		        <div class="habit-card-header__icon flex size-8 shrink-0 items-center justify-center">
		            <UTooltip
                  v-if="showDueTodayIconSignal"
                  :text="summary.sectionLabel"
                  :delay-duration="0"
                  :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
                >
                  <span class="flex size-7 items-center justify-center rounded-full" :class="habitIconShellClass">
                    <UIcon :name="summary.iconName" class="size-[1.05rem]" />
                  </span>
                </UTooltip>
                <span v-else class="flex size-7 items-center justify-center rounded-full" :class="habitIconShellClass">
                  <UIcon :name="summary.iconName" class="size-[1.15rem]" />
                </span>
		          </div>

          <div ref="headerTitleSlotEl" class="habit-card-header__title min-w-0">
            <UTooltip
              v-if="titleTooltip"
              class="inline-flex min-w-0 max-w-full py-1"
              :delay-duration="0"
              :content="titleTooltipContent"
              :ui="titleTooltipUi"
            >
              <template #content>
                <div class="flex min-w-0 max-w-full flex-col gap-1 text-xs">
                  <p v-if="titleTooltip.goal" class="break-words font-medium text-highlighted">
                    {{ titleTooltip.goal }}
                  </p>
                  <p v-if="titleTooltip.description" class="break-words text-muted">
                    {{ titleTooltip.description }}
                  </p>
                </div>
              </template>

              <div class="inline-flex min-w-0 max-w-full items-center">
                <h2 class="habit-title min-w-0 truncate whitespace-nowrap font-semibold leading-[1.08] tracking-[0.01em] text-highlighted" :class="titleTextClass">
                  {{ summary.title }}
                </h2>
              </div>
            </UTooltip>

            <div
              v-else
              class="inline-flex min-w-0 max-w-full flex-1 items-center"
            >
              <h2
                class="habit-title min-w-0 truncate whitespace-nowrap font-semibold leading-[1.08] tracking-[0.01em] text-highlighted"
                :class="titleTextClass"
              >
                {{ summary.title }}
              </h2>
            </div>
	          </div>
	
		        <div class="habit-card-header__actions flex shrink-0 items-center justify-end gap-1" :class="headerActionsClass" @click.stop>
	          <div
	            v-if="showStreak"
	            class="inline-flex h-7 items-center rounded-full px-1"
	            aria-label="Streak"
	          >
            <span class="flex items-center justify-center gap-0.5 text-[var(--habit-mark-warning)]">
              <UIcon name="i-solar-flame-bold-duotone" class="size-[1.05rem] text-orange-400 dark:text-orange-400" />
              <span class="text-sm font-semibold leading-none tabular-nums text-highlighted">{{ summary.streak }}</span>
            </span>
          </div>

          <UDropdownMenu
            :items="menuItems"
            :content="menuContent"
            :ui="menuUi"
          >
            <UButton
              :icon="appIcons.more"
              color="neutral"
              variant="ghost"
              size="xs"
              square
              aria-label="Habit actions"
              class="size-7"
              :ui="menuButtonUi"
              :loading="deleting || archiving"
              :disabled="deleting || archiving"
            />
          </UDropdownMenu>
        </div>
        <span
          ref="headerTitleMeasureEl"
          aria-hidden="true"
          class="habit-title habit-title-measure font-semibold tracking-[0.01em]"
          :class="titleTextClass"
        >
          {{ summary.title }}
        </span>
      </header>

      <div class="flex flex-1 flex-col px-[0.35rem] pb-[0.35rem]">
	        <div class="relative flex flex-1 items-center justify-center" :class="centerWellClass">
	          <div class="group/status relative inline-flex items-center justify-center px-6 py-5" @pointerleave="restoreExampleCenterAfterPointer">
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
	              <AppButton
	                size="sm"
	                class="pointer-events-auto flex size-[4.35rem] flex-col items-center justify-center gap-1 rounded-full p-1 text-center font-semibold transition duration-200 hover:scale-[1.02] active:scale-[0.98]"
	                @click="openActiveDate"
	              >
	                <span class="block text-[0.95rem] leading-none">
	                  Log
	                </span>
	                <span class="block text-[11px] font-semibold leading-none opacity-95 tabular-nums">
	                  {{ actionDateLabel }}
	                </span>
	              </AppButton>
	            </div>
	          </div>
	        </div>

        <div v-if="activeProgress.layout === 'single-day'" class="flex justify-center py-2">
          <button
            type="button"
            class="inline-flex h-8 min-w-[3.55rem] items-center justify-center overflow-hidden rounded-[0.45rem] border-2 px-3 text-[11px] font-semibold leading-none tabular-nums transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="activeSingleDayChipClass"
            style="border-color: var(--habit-current-marker-border);"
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
                    @click="handleHistoryMarkerClick(marker.key)"
                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.35rem]"
                      :class="cycleTileFrameClass(marker)"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.35rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <div
                      v-if="hasPartialCycleTileFill(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-10 rounded-[0.35rem] border border-[color:var(--habit-tile-muted-bg)]"
                    />
                    <div
                      v-if="marker.isToday"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-20 rounded-[0.35rem] border-2 border-[color:var(--habit-current-marker-border)]"
                    />
                    <span class="relative z-30" :class="cycleTileLabelClass(marker)">{{ marker.label.slice(0, 1) }}</span>
                  </button>

	                  <div
	                    v-else
	                    class="relative flex h-8 w-full items-center justify-center overflow-hidden rounded-[0.35rem] text-[10px] font-semibold uppercase tracking-[0.12em] opacity-80"
	                    :class="cycleTileClass(marker)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.35rem]"
                      :class="cycleTileFrameClass(marker)"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.35rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <div
                      v-if="hasPartialCycleTileFill(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-10 rounded-[0.35rem] border border-[color:var(--habit-tile-muted-bg)]"
                    />
                    <div
                      v-if="marker.isToday"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-20 rounded-[0.35rem] border-2 border-[color:var(--habit-current-marker-border)]"
                    />
                    <span class="relative z-30" :class="cycleTileLabelClass(marker)">{{ marker.label.slice(0, 1) }}</span>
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
                      <p v-if="markerTooltipDetail(marker)" class="text-muted">
                        {{ markerTooltipDetail(marker) }}
                      </p>
                    </div>
                  </template>

	                  <button
	                    v-if="!marker.isFuture && !marker.isInactive"
	                    type="button"
	                    class="relative h-[1.05rem] w-full overflow-hidden rounded-[0.25rem] transition duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
	                    :class="cycleTileClass(marker)"
		                    @click="handleHistoryMarkerClick(marker.key)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.25rem]"
                      :class="cycleTileFrameClass(marker)"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.25rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <div
                      v-if="hasPartialCycleTileFill(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-10 rounded-[0.25rem] border border-[color:var(--habit-tile-muted-bg)]"
                    />
                    <div
                      v-if="marker.isToday"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-20 rounded-[0.25rem] border-2 border-[color:var(--habit-current-marker-border)]"
                    />
                  </button>

	                  <div
	                    v-else
	                    class="relative h-[1.05rem] w-full overflow-hidden rounded-[0.25rem] opacity-80"
	                    :class="cycleTileClass(marker)"
	                  >
                    <div
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 rounded-[0.25rem]"
                      :class="cycleTileFrameClass(marker)"
                    />
                    <div
                      v-if="!isPassiveSuccessTile(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-x-0 bottom-0 rounded-[0.25rem]"
                      :class="cycleTileFillClass(marker)"
                      :style="cycleTileFillStyle(marker)"
                    />
                    <div
                      v-if="hasPartialCycleTileFill(marker)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-10 rounded-[0.25rem] border border-[color:var(--habit-tile-muted-bg)]"
                    />
                    <div
                      v-if="marker.isToday"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 z-20 rounded-[0.25rem] border-2 border-[color:var(--habit-current-marker-border)]"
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
          :loading="historyLoading"
          :error="historyError"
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

.habit-card-fill--feedback {
  animation: habitCardResolutionFill var(--habit-resolution-fill-duration) cubic-bezier(.45,0,.55,1) both;
}

@keyframes habitCardResolutionFill {
  from { height: var(--habit-resolution-fill-from); }
  to { height: var(--habit-resolution-fill-to); }
}

.habit-card-header {
  position: relative;
  display: grid;
  min-height: 2.75rem;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 0.625rem;
  padding: 0.55rem 0.65rem 0.125rem;
}

.habit-card-header--two-row {
  min-height: 3.9rem;
  grid-template-rows: auto auto;
  row-gap: 0.125rem;
  padding-top: 0.6rem;
  padding-bottom: 0.25rem;
}

.habit-card-header__icon {
  grid-column: 1;
}

.habit-card-header__title {
  grid-column: 2;
}

.habit-card-header__actions {
  grid-column: 3;
}

.habit-card-header__actions--menu-only {
  width: 1.75rem;
}

.habit-card-header__actions--with-streak {
  width: 5rem;
}

.habit-card-header--two-row .habit-card-header__icon,
.habit-card-header--two-row .habit-card-header__actions {
  grid-row: 1 / span 2;
  align-self: center;
}

.habit-card-header--two-row .habit-card-header__title {
  grid-row: 1 / span 2;
  align-self: center;
}

.habit-card-header--two-row .habit-card-header__title .habit-title {
  display: -webkit-box;
  overflow: hidden;
  white-space: normal !important;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.habit-title-measure {
  position: absolute;
  left: -10000px;
  top: 0;
  width: max-content;
  max-width: none;
  visibility: hidden;
  white-space: nowrap;
  pointer-events: none;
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
