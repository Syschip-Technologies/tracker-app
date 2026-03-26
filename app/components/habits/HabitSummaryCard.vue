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
  return 'tracker-card-surface';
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

const activeHistoryItem = computed(() => (
  selectedHistoryKey.value
    ? props.summary.historyItems.find((item) => item.key === selectedHistoryKey.value) ?? null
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
const dayDateTooltipFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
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
  return `${date.getDate()} ${monthShortFormatter.format(date)}`;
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
  const ring = activeProgress.value.ring;
  let tone = ring.textTone || ring.tone;

  // "Due today" should be conveyed via the alarm icon, not by tinting the central label.
  // If the only reason we're in warning is the due-today bucket (and progress is still 0),
  // keep the center label neutral.
  if (
    props.summary.sectionKey === 'due-today'
    && !ring.textTone
    && ring.tone === 'warning'
    && (ring.ratio || 0) <= 0
    && (ring.overRatio || 0) <= 0
  ) {
    tone = 'neutral';
  }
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

const cardFillRatio = computed(() => {
  const ring = activeProgress.value.ring;
  const ratio = Math.max(ring.ratio || 0, ring.overRatio || 0, 0);
  return Math.max(0, Math.min(1, ratio));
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
        'color-mix(in srgb, var(--habit-fill-success-bg) 80%, var(--ui-bg))',
        'color-mix(in srgb, var(--habit-fill-success-edge) 18%, var(--habit-fill-success-bg) 82%)'
      )
    : tone === 'warning'
      ? byTheme(
          'color-mix(in srgb, var(--habit-tile-warning-bg) 24%, var(--ui-bg))',
          'color-mix(in srgb, var(--habit-fill-warning-edge) 18%, var(--habit-fill-warning-bg) 82%)'
        )
      : tone === 'error'
        ? byTheme(
            'color-mix(in srgb, var(--habit-fill-error-bg) 76%, var(--ui-bg))',
            'color-mix(in srgb, var(--habit-fill-error-edge) 18%, var(--habit-fill-error-bg) 82%)'
          )
        : byTheme(
            'color-mix(in srgb, var(--habit-fill-neutral-bg) 74%, var(--ui-bg))',
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 16%, var(--habit-fill-neutral-bg) 84%)'
          );
  const accentEdge = tone === 'success'
    ? byTheme(
        'color-mix(in srgb, var(--habit-fill-success-edge) 82%, var(--ui-bg))',
        'color-mix(in srgb, var(--habit-fill-success-edge) 92%, white 6%)'
      )
    : tone === 'warning'
      ? byTheme(
          'color-mix(in srgb, var(--habit-tile-warning-bg) 42%, var(--color-yellow-500))',
          'color-mix(in srgb, var(--habit-fill-warning-edge) 90%, white 6%)'
        )
      : tone === 'error'
        ? byTheme(
            'color-mix(in srgb, var(--habit-fill-error-edge) 78%, var(--ui-bg))',
            'color-mix(in srgb, var(--habit-fill-error-edge) 88%, white 6%)'
          )
        : byTheme(
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 76%, var(--ui-bg))',
            'color-mix(in srgb, var(--habit-fill-neutral-edge) 84%, white 6%)'
          );

  const isPartial = heightPercent > 0 && heightPercent < 100;
  const waveMask = 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 100 100%27 preserveAspectRatio=%27none%27%3E%3Cpath d=%27M0 9 C 4 6.5, 8 6.5, 12 9 S 20 11.5, 24 9 S 32 6.5, 36 9 S 44 11.5, 48 9 S 56 6.5, 60 9 S 68 11.5, 72 9 S 80 6.5, 84 9 S 92 11.5, 96 9 S 98 8.2, 100 9 L100 100 L0 100 Z%27 fill=%27black%27/%3E%3C/svg%3E")';

  return {
    height: `${heightPercent}%`,
    backgroundImage: [
      `radial-gradient(140% 38% at 50% 0%, color-mix(in srgb, white 10%, ${accentEdge}) 0%, transparent 52%)`,
      `linear-gradient(180deg, color-mix(in srgb, white 4%, ${accentFill}) 0%, color-mix(in srgb, ${accentFill} 98%, white 2%) 14%, color-mix(in srgb, ${accentFill} 96%, ${accentEdge}) 44%, color-mix(in srgb, ${accentFill} 94%, var(--ui-bg)) 100%)`
    ].join(', '),
    borderTop: '0px',
    boxShadow: isPartial
      ? `inset 0 1px 0 color-mix(in srgb, white 10%, transparent), 0 -10px 18px -22px color-mix(in srgb, ${accentEdge} 24%, transparent)`
      : 'inset 0 1px 0 color-mix(in srgb, white 10%, transparent)'
    ,
    maskImage: isPartial ? waveMask : 'none',
    WebkitMaskImage: isPartial ? waveMask : 'none',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
    maskSize: '100% 100%',
    WebkitMaskSize: '100% 100%',
    maskPosition: 'center top',
    WebkitMaskPosition: 'center top'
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

const markerShellClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) {
    return 'border-dashed border-[color:color-mix(in_srgb,var(--ui-text-muted)_30%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_78%,var(--ui-bg))] text-muted';
  }
  if (marker.tone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_72%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_12%,transparent)] text-[var(--journal-green-text)]';
  }
  if (marker.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_78%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_14%,transparent)] text-[var(--journal-yellow-text)]';
  }
  if (marker.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_78%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_14%,transparent)] text-[var(--journal-red-text)]';
  }
  return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_26%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_72%,var(--ui-bg))] text-muted';
};

const markerOutlineClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) {
    return 'border-dashed border-[color:color-mix(in_srgb,var(--ui-text-muted)_30%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_68%,transparent)]';
  }
  if (marker.tone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--habit-fill-success-edge)_62%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--habit-fill-success-bg)_14%,transparent)]';
  }
  if (marker.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--habit-fill-warning-edge)_60%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--habit-fill-warning-bg)_14%,transparent)]';
  }
  if (marker.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--habit-fill-error-edge)_56%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--habit-fill-error-bg)_14%,transparent)]';
  }
  return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_26%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_56%,transparent)]';
};

const markerTrackClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive) return 'bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_80%,var(--ui-bg))]';
  if (marker.tone === 'success') return 'bg-[color:color-mix(in_srgb,var(--habit-fill-success-bg)_22%,var(--ui-bg))]';
  if (marker.tone === 'warning') return 'bg-[color:color-mix(in_srgb,var(--habit-fill-warning-bg)_20%,var(--ui-bg))]';
  if (marker.tone === 'error') return 'bg-[color:color-mix(in_srgb,var(--habit-fill-error-bg)_18%,var(--ui-bg))]';
  return 'bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_72%,var(--ui-bg))]';
};

const markerFillClass = (marker: HabitPeriodMarker) => {
  if (marker.tone === 'success') return 'border border-[color:color-mix(in_srgb,var(--habit-fill-success-edge)_54%,transparent)] bg-[color:color-mix(in_srgb,var(--habit-fill-success-bg)_72%,var(--ui-bg))] shadow-[inset_0_1px_0_color-mix(in_srgb,white_20%,transparent)]';
  if (marker.tone === 'warning') return 'border border-[color:color-mix(in_srgb,var(--habit-fill-warning-edge)_52%,transparent)] bg-[color:color-mix(in_srgb,var(--habit-fill-warning-bg)_66%,var(--ui-bg))] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)]';
  if (marker.tone === 'error') return 'border border-[color:color-mix(in_srgb,var(--habit-fill-error-edge)_48%,transparent)] bg-[color:color-mix(in_srgb,var(--habit-fill-error-bg)_62%,var(--ui-bg))] shadow-[inset_0_1px_0_color-mix(in_srgb,white_16%,transparent)]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_55%,transparent)]';
};

const cycleTileClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) return 'text-muted';
  const passiveSuccess = marker.tone === 'success' && marker.fill <= 0 && marker.overFill <= 0;
  if (passiveSuccess) return 'text-[var(--habit-mark-success)]';
  const noProgressUnmet = (marker.tone === 'warning' || marker.tone === 'error') && marker.fill <= 0 && marker.overFill <= 0;
  if (noProgressUnmet) return 'text-muted';
  if (marker.tone === 'success') return 'text-[var(--habit-mark-success)]';
  if (marker.tone === 'warning') return 'text-[var(--habit-mark-warning)]';
  if (marker.tone === 'error') return 'text-[var(--habit-mark-error)]';
  return 'text-muted';
};

const cycleTileFrameClass = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) {
    return 'border-dashed border-[color:color-mix(in_srgb,var(--ui-text-muted)_30%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_76%,var(--ui-bg))]';
  }

  const passiveSuccess = marker.tone === 'success' && marker.fill <= 0 && marker.overFill <= 0;
  if (passiveSuccess) {
    return 'border-[color:color-mix(in_srgb,var(--habit-fill-success-edge)_48%,transparent)] bg-[color:color-mix(in_srgb,var(--habit-fill-success-bg)_18%,var(--ui-bg))]';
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
  // Match history bar shades exactly.
  if (isPassiveSuccessTile(marker)) return 'bg-transparent';
  if (marker.tone === 'success') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-success-bg)_92%,var(--ui-bg))]';
  if (marker.tone === 'warning') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-warning-bg)_90%,var(--ui-bg))]';
  if (marker.tone === 'error') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-error-bg)_88%,var(--ui-bg))]';
  return 'bg-transparent';
};

const cycleTileFillStyle = (marker: HabitPeriodMarker) => {
  if (marker.isInactive || marker.isFuture) return { height: '0%' };
  // Ensure missed/at-risk states still read as "colored" even when fill is 0.
  if (isPassiveSuccessTile(marker)) return { height: '0%' };
  const visibleFill = marker.tone === 'success'
    // Keep success tiles legible even when fill is 0 (except passive success, handled above).
    ? Math.max(marker.fill, marker.overFill, marker.fill > 0 ? 0 : 0.18)
    // Never synthesize fill for unmet (warning/error) when progress is 0.
    : Math.max(marker.fill, marker.overFill, 0);
  const pct = Math.round(clamp01(visibleFill) * 100);
  return pct <= 0 ? { height: '0%' } : { height: `${pct}%` };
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
      root: `relative overflow-hidden rounded-lg border border-transparent ${cardClass} ring-0 shadow-none`,
      body: 'p-0 -m-1',
    }"
  >
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 z-0 opacity-100"
      :style="cardFillStyle"
    />

    <UTooltip
      v-if="summary.sectionKey === 'due-today'"
      text="Due today"
      :delay-duration="0"
      :content="{ side: 'bottom', align: 'start', sideOffset: 10 }"
    >
	      <div
	        class="absolute left-0 top-0 z-20 flex size-7 items-center justify-center rounded-br-sm bg-[var(--habit-pill-warning-bg)] ring-1 ring-inset ring-[var(--habit-fill-warning-edge)]"
	        aria-label="Due today"
	      >
	        <UIcon name="i-lucide-alarm-clock" class="size-3.5 text-[var(--habit-mark-warning)]" aria-hidden="true" />
	      </div>
	    </UTooltip>

	    <article class="habit-card relative z-10 flex h-full min-h-[14.5rem] flex-col">
		      <header class="relative flex min-h-10 items-center justify-center gap-3 px-[0.4rem] pb-0.5 pt-[0.4rem]">
		        <div class="flex w-full min-w-0 max-w-[min(30rem,calc(100%-7.5rem))] -translate-x-[1.1875rem] flex-row items-center justify-center gap-0.5">
		          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl">
		            <UIcon :name="summary.iconName" class="size-5 text-primary" />
		          </div>

          <div class="flex min-w-0 items-center gap-2">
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

              <h2 class="habit-title min-w-0 flex-1 truncate whitespace-nowrap leading-[1.08] tracking-widest text-highlighted" :class="titleTextClass">
                {{ summary.title }}
              </h2>
            </UTooltip>

            <h2
              v-else
              class="habit-title min-w-0 flex-1 truncate whitespace-nowrap font-semibold leading-[1.08] tracking-tight text-highlighted"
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
              <UIcon name="i-lucide-flame" class="size-[1.05rem] text-red-400" />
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
	                class="pointer-events-auto flex size-[4.35rem] flex-col items-center justify-center gap-1 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_92%,black_6%)] p-1 text-center font-semibold text-primary-foreground shadow-[0_10px_24px_color-mix(in_srgb,var(--ui-primary)_20%,transparent)] transition duration-200 hover:scale-[1.02] hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_92%,black_10%)] active:scale-[0.98] dark:bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,black_34%)] dark:hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_74%,black_30%)]"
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
            :class="activeSingleDayIsCurrent ? 'border-primary/70 bg-[color:color-mix(in_srgb,var(--ui-primary)_8%,transparent)] text-highlighted' : 'bg-[color:color-mix(in_srgb,var(--ui-border)_10%,transparent)] text-muted'"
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
          :selected-key="selectedHistoryKey ?? undefined"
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
