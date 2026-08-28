<script setup lang="ts">
			import { useToast } from '@nuxt/ui/composables/useToast';
			import { useTodayKeyState } from '~/composables/useTodayState';
		import { computed, ref, watch } from 'vue';
		import type { HabitEntry, Habit, HabitEntryInput } from '~~/lib/domain/habits';
		import { formatNumberTrim, formatTimePartsSmart, formatTimeSecondsSmart, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
		import { getHabitDayTileState, getHabitPeriodStackState, type HabitPeriodStackState } from '~~/lib/domain/habitProgress';
		import { formatHomeHabitProgressLabel } from '~~/lib/domain/homeHabits';
		import { useHabitEntries } from '~/composables/useHabitEntries';
		import { useHabitChartCache } from '~/composables/useHabitChartCache';

const props = defineProps<{
  open: boolean
  habit: Habit | null
  date: string | null
  mobile?: boolean
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:date', value: string | null): void
  (e: 'optimistic' | 'saved' | 'closed'): void
}>();

const saving = ref(false);
const toast = useToast();
const appApi = useAppApi();
const saveTokens = new Map<string, string>();
const MAX_ENTRIES_PER_DAY = 10;
const entries = ref<number[]>([0]);
const entriesParts = ref<Array<{ hh?: number; mm?: number; ss?: number }>>([{ hh: 0, mm: 0, ss: 0 }]);
const showAnimation = ref(false);
const today = useTodayKeyState();
const haptics = useNativeHaptics();
const { weekStartsOn } = useUserPreferences();
const mobileSheetElement = ref<HTMLElement | null>(null);
let mobileSheetPreviousFocus: HTMLElement | null = null;
const mobileSheetDragY = ref(0);
const mobileOverlayOpen = computed(() => Boolean(props.mobile && props.open));
let mobileSheetDragStartY: number | null = null;
let mobileStepDelay: ReturnType<typeof setTimeout> | null = null;
let mobileStepInterval: ReturnType<typeof setInterval> | null = null;
let mobileAutosaveTimer: ReturnType<typeof setTimeout> | null = null;
let activeSaveCount = 0;

function handleCloseAutoFocus(event: Event) {
  event.preventDefault();
}

const habitTitle = computed(() => (props.habit?.title || 'Habit').trim() || 'Habit');

const formatTimeValueLong = (value: number, unit?: string | null): string => {
  const u = String(unit ?? '').trim().toLowerCase();
  const n = formatNumberTrim(value, 2);

  const isMinute = u === 'm' || u === 'min' || u === 'mins' || u === 'minute' || u === 'minutes';
  const isHour = u === 'h' || u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours';
  const isSecond = u === 's' || u === 'sec' || u === 'secs' || u === 'second' || u === 'seconds';

  if (isMinute) return `${n} ${value === 1 ? 'minute' : 'minutes'}`;
  if (isHour) return `${n} ${value === 1 ? 'hour' : 'hours'}`;
  if (isSecond) return `${n} ${value === 1 ? 'second' : 'seconds'}`;

  return formatTimeValueShort(value, unit);
};

const numberInputStyle = (value: unknown, minChars = 2) => {
  const raw = value == null ? '' : String(value);
  const ch = Math.max(minChars, raw.length || 1);
  // Extra room accounts for input padding + native number spinners.
  return { width: `calc(${ch}ch + 3rem)` };
};
const dayMonthLabel = computed(() => {
  if (!props.date) return '';
  try {
    const [y, m, d] = props.date.split('-').map(n => Number.parseInt(n, 10));
    const dt = new Date(y || 1970, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
});
const dayMonthPillLabel = computed(() => {
  if (!props.date) return '';
  try {
    const [y, m, d] = props.date.split('-').map(n => Number.parseInt(n, 10));
    const dt = new Date(y || 1970, (m || 1) - 1, d || 1);
    const day = dt.getDate();
    const mon = dt.toLocaleDateString(undefined, { month: 'short' });
    return `${day} ${mon}`;
  } catch {
    return '';
  }
});
const modalDescription = computed(() => {
  const label = dayMonthPillLabel.value || 'selected day';
  return `Update ${habitTitle.value} for ${label}.`;
});

const mobileDateValue = computed(() => props.date ? new Date(`${props.date}T12:00:00Z`) : null);
const mobileWeekdayLabel = computed(() => mobileDateValue.value
  ? new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(mobileDateValue.value)
  : '');
const mobileCalendarDateLabel = computed(() => mobileDateValue.value
  ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(mobileDateValue.value)
  : '');

const canMoveBackward = computed(() => Boolean(props.date && (!props.habit?.startDate || props.date > props.habit.startDate)));
const canMoveForward = computed(() => Boolean(props.date && props.date < today.value));

function moveDate(days: number) {
  if (!props.date || (days < 0 && !canMoveBackward.value) || (days > 0 && !canMoveForward.value)) return;
  const date = new Date(`${props.date}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  const next = date.toISOString().slice(0, 10);
  if (next > today.value || (props.habit?.startDate && next < props.habit.startDate)) return;
  flushMobileAutosave();
  emit('update:date', next);
  void haptics.selection();
}

function closeMobileSheet() {
  flushMobileAutosave();
  emit('update:open', false);
}
useMobileOverlayBack(mobileOverlayOpen, closeMobileSheet);

function startMobileSheetDrag(event: PointerEvent) {
  mobileSheetDragStartY = event.clientY;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function moveMobileSheetDrag(event: PointerEvent) {
  if (mobileSheetDragStartY === null) return;
  mobileSheetDragY.value = Math.max(0, event.clientY - mobileSheetDragStartY);
}

function finishMobileSheetDrag() {
  if (mobileSheetDragY.value > 90) closeMobileSheet();
  mobileSheetDragStartY = null;
  mobileSheetDragY.value = 0;
}

const goalDirection = computed(() => props.habit?.currentConfig?.direction ?? 'at-least');
const trackingMode = computed(() => props.habit?.currentConfig?.trackingMode ?? 'boolean');
const isOncePerDay = computed(() => {
  const cfg = props.habit?.currentConfig;
  return cfg?.trackingMode === 'boolean' && Boolean(cfg.boolean?.oncePerDay);
});
const isAvoidOncePerDay = computed(() => isOncePerDay.value && goalDirection.value === 'at-most');
const oncePerDayUiLabel = computed(() => (
  isAvoidOncePerDay.value
    ? (oncePerDayDone.value ? 'Did it' : 'Avoided')
    : (oncePerDayDone.value ? 'Done' : 'Not done')
));
const oncePerDayIcon = computed(() => (
  isAvoidOncePerDay.value && oncePerDayDone.value
    ? 'i-lucide-x'
    : 'i-lucide-check'
));

const measuredUnit = computed(() => props.habit?.currentConfig?.measured?.goalUnit || props.habit?.currentConfig?.measured?.unit || '');
const measuredFormat = computed(() => props.habit?.currentConfig?.measured?.timeFormat || null);
const measuredFormatLower = computed(() => (measuredFormat.value || '').toLowerCase());
const measuredCategory = computed(() => props.habit?.currentConfig?.measured?.category || null);
const isCountCategory = computed(() => measuredCategory.value === 'count');
const isTimePartsFormat = computed(() => {
  if (measuredCategory.value !== 'time') return false;
  const fmt = (measuredFormat.value || '').toLowerCase();
  return fmt === 'hh:mm:ss' || fmt === 'hh:mm' || fmt === 'mm:ss';
});

const { map: entriesMap, upsertLocal, removeLocal } = useHabitEntries();
const { noteEntry: noteChartEntry } = useHabitChartCache();

const oncePerDayStatus = ref<'done' | 'not-done'>('not-done');
const oncePerDaySelectionTouched = ref(false);
const oncePerDayDone = computed<boolean>({
  get: () => oncePerDayStatus.value === 'done',
  set: (v) => {
    oncePerDayStatus.value = v ? 'done' : 'not-done';
  }
});

const habitTickCheckboxUi = {
  base: 'rounded-xs ring ring-inset ring-accented overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary p-[2.5px]',
  indicator: 'flex items-center justify-center size-full bg-transparent text-primary rounded-xs',
  icon: 'size-3.5'
} as const;

function countLabelFor(value: number): string {
  const m = props.habit?.currentConfig?.measured;
  if (!m || m.category !== 'count') return '';
  const v = Math.max(0, Math.round(Number(value) || 0));
  const singular = m.countLabelSingular || 'time';
  const plural = m.countLabelPlural || 'times';
  return v === 1 ? singular : plural;
}

function timesLabelFor(value: number): string {
  const v = Math.max(0, Math.round(Number(value) || 0));
  return v === 1 ? 'time' : 'times';
}

const currentEntry = computed<HabitEntry | null>(() => {
  if (!props.habit || !props.date) return null;
  const list = entriesMap.value[props.habit.id] || [];
  return list.find((e) => e.entryDate === props.date) || null;
});

	function partsToSeconds(parts: { hh?: number; mm?: number; ss?: number }, fmt?: string | null) {
	  const hh = Number(parts.hh ?? 0);
	  const mm = Number(parts.mm ?? 0);
	  const ss = Number(parts.ss ?? 0);
  const f = (fmt || '').toLowerCase();
  if (f === 'mm:ss') return mm * 60 + ss;
  return hh * 3600 + mm * 60 + ss;
}

function secondsToParts(totalSeconds: number, fmt?: string | null) {
  const f = (fmt || '').toLowerCase();
  if (!Number.isFinite(totalSeconds)) totalSeconds = 0;
  totalSeconds = Math.max(0, totalSeconds);
  if (f === 'mm:ss') {
    const mm = Math.floor(totalSeconds / 60);
    const ss = totalSeconds % 60;
    return { hh: 0, mm, ss };
  }
  // default hh:mm or hh:mm:ss
  const hh = Math.floor(totalSeconds / 3600);
  const rem = totalSeconds - hh * 3600;
  const mm = Math.floor(rem / 60);
  const ss = rem - mm * 60;
  return { hh, mm, ss };
}

const entryCount = computed(() => isTimePartsFormat.value ? entriesParts.value.length : entries.value.length);
const entryIndices = computed(() => {
  const n = entryCount.value;
  return Array.from({ length: n }, (_, i) => n - 1 - i);
});

const recordedDidText = computed(() => {
  const cfg = props.habit?.currentConfig;
  if (!cfg) return '';

  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    if (cfg.boolean.oncePerDay) {
      if (isAvoidOncePerDay.value) {
        if (oncePerDayStatus.value === 'done') return 'Did it';
        if (oncePerDayStatus.value === 'not-done') return 'Avoided';
      } else {
        if (oncePerDayStatus.value === 'done') return 'Done';
        if (oncePerDayStatus.value === 'not-done') return 'Not done';
      }
    }
    const actual = Math.max(0, Math.round(Number(total.value) || 0));
    const label = actual === 1 ? 'time' : 'times';
    return `${actual} ${label}`;
  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;

    // Actual
    const actualText = (() => {
      if (m.category === 'count') {
        const v = Math.max(0, Math.round(Number(total.value) || 0));
        const singular = m.countLabelSingular || 'time';
        const plural = m.countLabelPlural || 'times';
        const label = v === 1 ? singular : plural;
        return `${v} ${label}`;
      }
      if (m.category === 'time') {
        return isTimePartsFormat.value
          ? formatTimeSecondsSmart(total.value, m.timeFormat)
          : formatTimeValueLong(total.value, m.goalUnit || m.unit || '');
      }
      return `${total.value}${measuredUnit.value ? ` ${measuredUnit.value}` : ''}`;
    })();

    return actualText;
  }

  return '';
});

		const recordedSentenceParts = computed(() => {
		  const date = dayMonthLabel.value;
		  const hasDate = !!date;
		  const title = habitTitle.value;

		  const asParts = (pre: string, post: string) => ({ pre, title, post });

			if (trackingMode.value === 'boolean' && isOncePerDay.value) {
			  if (oncePerDayStatus.value === 'done') {
			    return asParts('', hasDate ? ` done on ${date}.` : ' done.');
			  }
			  if (oncePerDayStatus.value === 'not-done') {
			    return asParts('', hasDate ? ` not done on ${date}.` : ' not done.');
			  }
			}

			if (trackingMode.value === 'boolean') {
			  const actual = Math.max(0, Math.round(Number(total.value) || 0));
			  if (actual === 0) {
			    return asParts('No ', hasDate ? ` recorded on ${date}.` : ' recorded.');
			  }
			  const timesLabel = actual === 1 ? 'time' : 'times';
			  return asParts('', hasDate ? ` ${actual} ${timesLabel} on ${date}.` : ` ${actual} ${timesLabel}.`);
			}

			// Measured
		  const did = recordedDidText.value || '0';
		  if (!did || total.value <= 0) {
		    return asParts('No ', hasDate ? ` recorded on ${date}.` : ' recorded.');
		  }
		  return asParts(`${did} of `, hasDate ? ` on ${date}.` : '.');
		});

		const goalSummary = computed(() => {
		  const cfg = props.habit?.currentConfig;
		  if (!cfg) return '';

		  const formatCadenceSlash = (interval: number, unit: string) => {
		    const n = Number.isFinite(interval) && interval > 0 ? Math.trunc(interval) : 1;
		    const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
		    if (n === 1) return `/ ${base}`;
		    return `/ ${n} ${base}s`;
		  };
		  const dirText = goalDirection.value === 'at-least' ? 'At least' : 'At most';

		  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
		    const count = cfg.boolean.count ?? 1;
		    const unit = cfg.boolean.unit;
		    const interval = cfg.boolean.interval ?? 1;
	    const cadence = formatCadenceSlash(interval, unit);
	    return `${dirText} ${count}× ${cadence}`;
	  }

		  if (cfg.trackingMode === 'measured' && cfg.measured) {
		    const m = cfg.measured;
		    const cadence = formatCadenceSlash(m.cadenceInterval, m.cadenceUnit);

		    let goalText = '';
		    if (m.category === 'count') {
		      const goal = Number(m.everyCount ?? 0);
		      const singular = (m.countLabelSingular || 'unit').trim();
		      const plural = (m.countLabelPlural || 'units').trim();
		      const label = goal === 1 ? singular : plural;
		      goalText = goal ? `${goal} ${label}` : `0 ${plural}`;
		    } else if (m.category === 'time') {
		      if (m.goalParts) {
		        goalText = formatTimePartsSmart(m.goalParts, m.timeFormat);
		      } else if (m.goalValue != null) {
		        goalText = formatTimeValueShort(m.goalValue, m.goalUnit || m.unit || '');
		      } else {
		        goalText = 'time';
		      }
		    } else if (m.goalValue != null) {
		      goalText = `${m.goalValue} ${m.goalUnit || m.unit || ''}`.trim();
		    } else {
		      goalText = m.category;
		    }
		    return `${dirText} ${goalText} ${cadence}`;
		  }

	  return '';
	});

watch(() => [props.open, props.date] as const, ([open]) => {
  if (open) initDefaults();
}, { immediate: true });

function initDefaults() {
  showAnimation.value = false;
  oncePerDaySelectionTouched.value = false;
  if (!props.habit || !props.date) {
    entries.value = [0];
    entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
    return;
  }
  const existing = currentEntry.value;
	  if (trackingMode.value === 'boolean') {
	    if (isOncePerDay.value) {
	      if (existing && existing.valueCount != null) {
	        oncePerDayStatus.value = existing.valueCount > 0 ? 'done' : 'not-done';
	      } else {
	        oncePerDayStatus.value = 'not-done';
	      }
	      entries.value = [0];
	      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
	      return;
	    }
	
	    if (existing && existing.valueCount != null) {
	      entries.value = [existing.valueCount];
	      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
	      return;
    }
    // For days with no existing entry, always start from 0 regardless
    // of goal direction or target frequency.
    entries.value = [0];
    entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
  } else {
    const m = props.habit.currentConfig?.measured;
    if (existing && m) {
      if (isTimePartsFormat.value && m.category === 'time') {
        const parts = existing.valueParts ?? secondsToParts(existing.valueNumber ?? 0, m.timeFormat);
        entriesParts.value = [parts || { hh: 0, mm: 0, ss: 0 }];
        entries.value = [partsToSeconds(parts, m.timeFormat)];
      } else if (m.category === 'count') {
        const base = existing.valueCount ?? 0;
        entries.value = [base];
        entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
      } else {
        const base = existing.valueNumber ?? 0;
        entries.value = [base];
        entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
      }
      return;
    }
    if (isTimePartsFormat.value) {
      // For time-based goals, default to 0 duration for untouched days.
      const zeroParts = secondsToParts(0, measuredFormat.value || 'hh:mm:ss');
      entriesParts.value = [zeroParts];
      entries.value = [0];
    } else {
      // For other measured categories, default to 0 for untouched days.
      entries.value = [0];
      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
    }
  }
}

const total = computed(() => {
  if (isTimePartsFormat.value) {
    return entriesParts.value.reduce((acc, p) => acc + partsToSeconds(p, measuredFormat.value || 'hh:mm:ss'), 0);
  }
  return entries.value.reduce((a, b) => a + (Number(b) || 0), 0);
});

const mobileMeasuredGoal = computed(() => {
  const boolean = props.habit?.currentConfig?.boolean;
  if (trackingMode.value === 'boolean' && boolean) return Number(boolean.count ?? 1);
  const measured = props.habit?.currentConfig?.measured;
  if (!measured) return 0;
  if (measured.category === 'count') return Number(measured.everyCount ?? 0);
  if (measured.category === 'time' && measured.goalParts) return partsToSeconds(measured.goalParts, measured.timeFormat);
  return Number(measured.goalValue ?? 0);
});

const mobilePreviewEntries = computed<HabitEntry[]>(() => {
  const habit = props.habit;
  const date = props.date;
  if (!habit || !date) return [];

  const existingEntries = entriesMap.value[habit.id] || [];
  const otherEntries = existingEntries.filter((entry) => entry.entryDate !== date);
  const draftValue = isOncePerDay.value
    ? (oncePerDayStatus.value === 'done' ? 1 : 0)
    : total.value;
  const hasDraftEntry = Boolean(currentEntry.value)
    || (isOncePerDay.value ? oncePerDaySelectionTouched.value : draftValue > 0);
  if (!hasDraftEntry) return otherEntries;

  const existing = currentEntry.value;
  const preview: HabitEntry = {
    id: existing?.id ?? `${habit.id}:${date}:preview`,
    habitId: habit.id,
    entryDate: date,
    valueNumber: null,
    valueCount: null,
    valueParts: null,
    note: existing?.note ?? null,
    createdAt: existing?.createdAt ?? '1970-01-01T00:00:00.000Z',
    updatedAt: existing?.updatedAt ?? '1970-01-01T00:00:00.000Z'
  };

  if (trackingMode.value === 'boolean' || measuredCategory.value === 'count') {
    preview.valueCount = Math.max(0, Math.round(draftValue));
  } else {
    preview.valueNumber = draftValue;
    if (measuredCategory.value === 'time' && isTimePartsFormat.value) {
      preview.valueParts = secondsToParts(draftValue, measuredFormat.value);
    }
  }

  return [...otherEntries, preview];
});

const mobileProgressState = computed<HabitPeriodStackState>(() => {
  if (!props.habit || !props.date) {
    const date = props.date || today.value;
    return { start: date, end: date, fill: 0, actual: 0, required: null, color: 'neutral' };
  }
  return getHabitPeriodStackState(
    props.habit,
    mobilePreviewEntries.value,
    props.date,
    today.value,
    { weekStartsOn: weekStartsOn.value }
  );
});

const mobileProgress = computed(() => Math.round(mobileProgressState.value.fill * 100));
const mobileProgressLabel = computed(() => {
  if (!props.habit) return '';
  return formatHomeHabitProgressLabel(
    props.habit,
    mobileProgressState.value.actual,
    mobileProgressState.value.required
  );
});
const mobileProgressTitle = computed(() => goalDirection.value === 'at-most' ? 'Limit Goal' : 'Goal progress');

const mobileGoalLabel = computed(() => {
  if (!mobileMeasuredGoal.value) return goalSummary.value;
  if (trackingMode.value === 'boolean') return `${mobileMeasuredGoal.value} ${mobileMeasuredGoal.value === 1 ? 'time' : 'times'}`;
  const measured = props.habit?.currentConfig?.measured;
  if (measured?.category === 'count') {
    return `${formatNumberTrim(mobileMeasuredGoal.value, 0)} ${countLabelFor(mobileMeasuredGoal.value)}`;
  }
  if (measured?.category === 'time' && isTimePartsFormat.value) {
    return formatTimeSecondsSmart(mobileMeasuredGoal.value, measured.timeFormat);
  }
  return formatTimeValueShort(mobileMeasuredGoal.value, measuredUnit.value);
});

const mobileGoalSummary = computed(() => {
  const config = props.habit?.currentConfig;
  if (!config) return '';
  const cadenceUnit = config.trackingMode === 'boolean'
    ? config.boolean?.unit
    : config.measured?.cadenceUnit;
  const cadenceInterval = config.trackingMode === 'boolean'
    ? config.boolean?.interval
    : config.measured?.cadenceInterval;
  const cadence = cadenceInterval === 1
    ? cadenceUnit === 'week' ? 'Weekly' : cadenceUnit === 'month' ? 'Monthly' : 'Daily'
    : cadenceInterval === 2 && cadenceUnit === 'week' ? 'Biweekly'
    : `Every ${cadenceInterval || 1} ${cadenceUnit || 'day'}s`;

  if (config.trackingMode === 'boolean' && config.boolean) {
    const count = Number(config.boolean.count ?? 1);
    if (config.boolean.oncePerDay) {
      if (goalDirection.value === 'at-most') {
        return cadence === 'Daily' && count === 1
          ? 'Daily goal · Avoid'
          : `${cadence} limit · Up to ${count} ${count === 1 ? 'day' : 'days'}`;
      }
      return cadence === 'Daily' && count === 1
        ? 'Daily goal · Mark done'
        : `${cadence} goal · ${count} ${count === 1 ? 'day' : 'days'}`;
    }
    return `${cadence} ${goalDirection.value === 'at-most' ? 'limit' : 'goal'} · ${goalDirection.value === 'at-most' ? 'Up to ' : ''}${count} ${count === 1 ? 'time' : 'times'}`;
  }
  return `${cadence} goal · ${mobileGoalLabel.value}`;
});

type MobileCadenceDayState = 'empty' | 'success' | 'warning' | 'error';

const mobileCadenceDays = computed<Array<{ date: string; state: MobileCadenceDayState }>>(() => {
  const habit = props.habit;
  if (!habit || !props.date || !isOncePerDay.value) return [];

  const [startYear, startMonth, startDay] = mobileProgressState.value.start.split('-').map(Number);
  const [endYear, endMonth, endDay] = mobileProgressState.value.end.split('-').map(Number);
  const start = new Date(Date.UTC(startYear || 1970, (startMonth || 1) - 1, startDay || 1));
  const end = new Date(Date.UTC(endYear || 1970, (endMonth || 1) - 1, endDay || 1));
  const span = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (span < 1 || span > 14) return [];

  const entriesByDate = new Map(mobilePreviewEntries.value.map((entry) => [entry.entryDate, entry]));
  return Array.from({ length: span }, (_, index) => {
    const date = new Date(start.getTime() + index * 86_400_000);
    const dateKey = [
      date.getUTCFullYear(),
      String(date.getUTCMonth() + 1).padStart(2, '0'),
      String(date.getUTCDate()).padStart(2, '0')
    ].join('-');
    const color = getHabitDayTileState(habit, entriesByDate.get(dateKey), dateKey, today.value).color;
    return { date: dateKey, state: color === 'neutral' ? 'empty' : color };
  });
});

const mobileCadenceSummary = computed(() => {
  if (!mobileCadenceDays.value.length) return '';
  const actual = Math.max(0, Math.round(mobileProgressState.value.actual));
  const required = Math.max(0, Math.round(mobileProgressState.value.required ?? 0));
  if (mobileCadenceDays.value.length === 1) {
    const hasReport = mobilePreviewEntries.value.some((entry) => (
      entry.entryDate === props.date
      && (entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null)
    ));
    if (!hasReport) return 'Not logged';
    if (isAvoidOncePerDay.value) return actual > 0 ? 'Did it' : 'Avoided';
    return actual > 0 ? 'Done' : 'Not done';
  }
  if (goalDirection.value === 'at-most') {
    return `${actual}/${required} used`;
  }
  return `${actual}/${required} done`;
});

const mobileBooleanChoices = computed(() => (
  isAvoidOncePerDay.value
    ? [
        { value: 'not-done' as const, label: 'Avoided', icon: 'i-lucide-shield-check', tone: 'success' },
        { value: 'done' as const, label: 'Did it', icon: 'i-lucide-circle-x', tone: 'error' }
      ]
    : [
        { value: 'not-done' as const, label: 'Not done', icon: 'i-lucide-circle-x', tone: 'error' },
        { value: 'done' as const, label: 'Done', icon: 'i-lucide-circle-check', tone: 'success' }
      ]
));

const mobileStepAmount = computed(() => {
  const measured = props.habit?.currentConfig?.measured;
  if (!measured) return 1;
  if (measured.category === 'time' && isTimePartsFormat.value) return 15 * 60;
  if (measured.category === 'time') {
    const unit = (measured.goalUnit || measured.unit || '').toLowerCase();
    return ['hr', 'hrs', 'hour', 'hours', 'h'].includes(unit) ? 0.25 : 15;
  }
  return 1;
});

function setMobileTotal(value: number) {
  const safe = Math.max(0, Math.min(1_000_000, value));
  if (isTimePartsFormat.value) {
    entriesParts.value = [secondsToParts(safe, measuredFormat.value || 'hh:mm:ss')];
    entries.value = [safe];
    return;
  }
  entries.value = [safe];
}

function changeMobileValue(direction: -1 | 1, multiplier = 1) {
  setMobileTotal(total.value + (mobileStepAmount.value * direction * multiplier));
  void haptics.selection();
}

function stopMobileStep() {
  if (mobileStepDelay) clearTimeout(mobileStepDelay);
  if (mobileStepInterval) clearInterval(mobileStepInterval);
  mobileStepDelay = null;
  mobileStepInterval = null;
}

function startMobileStep(direction: -1 | 1) {
  stopMobileStep();
  changeMobileValue(direction);
  mobileStepDelay = setTimeout(() => {
    let repeats = 0;
    mobileStepInterval = setInterval(() => {
      repeats += 1;
      changeMobileValue(direction, repeats > 10 ? 4 : repeats > 5 ? 2 : 1);
    }, 130);
  }, 420);
}

async function selectMobileBooleanState(status: 'done' | 'not-done') {
  oncePerDayStatus.value = status;
  oncePerDaySelectionTouched.value = true;
  showAnimation.value = isAvoidOncePerDay.value ? status === 'not-done' : status === 'done';
  void persistDraft();
  await haptics.impact('medium');
}

async function clearMobileDay() {
  cancelMobileAutosave();
  await haptics.impact('light');
  await resetDayToDefaults();
}

watch(() => [props.open, props.mobile] as const, ([open, mobile], [wasOpen]) => {
  if (!import.meta.client || !mobile) return;
  if (wasOpen && !open) flushMobileAutosave();
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) {
    mobileSheetPreviousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void nextTick(() => mobileSheetElement.value?.focus({ preventScroll: true }));
  } else if (mobileSheetPreviousFocus) {
    mobileSheetPreviousFocus.focus({ preventScroll: true });
    mobileSheetPreviousFocus = null;
  }
});

onBeforeUnmount(() => {
  stopMobileStep();
  flushMobileAutosave();
  if (import.meta.client) document.body.style.overflow = '';
});

function handleMobileEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.mobile && props.open) closeMobileSheet();
}

onMounted(() => {
  if (import.meta.client) window.addEventListener('keydown', handleMobileEscape);
});

onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', handleMobileEscape);
});

function addEntry() {
  if (entryCount.value >= MAX_ENTRIES_PER_DAY) {
    toast?.add?.({ title: `Max ${MAX_ENTRIES_PER_DAY} entries`, description: 'This day already has the maximum number of entries.', color: 'warning' });
    return;
  }
  if (isTimePartsFormat.value) {
    const clone = entriesParts.value[0] || { hh: 0, mm: 0, ss: 0 };
    entriesParts.value = [...entriesParts.value, { ...clone }];
  } else {
    entries.value = [...entries.value, entries.value[0] ?? 0];
  }
}
function removeEntry(idx: number) {
  if (isTimePartsFormat.value) {
    if (entriesParts.value.length <= 1) return;
    const next = [...entriesParts.value];
    next.splice(idx, 1);
    entriesParts.value = next;
  } else {
    if (entries.value.length <= 1) return;
    const next = [...entries.value];
    next.splice(idx, 1);
    entries.value = next;
  }
}
function reset() {
  void resetDayToDefaults();
}

async function resetDayToDefaults() {
  if (!props.habit || !props.date) {
    initDefaults();
    return;
  }
  if (saving.value) return;

  const habitId = props.habit.id;
  const dateKey = props.date;
  const existing = currentEntry.value;
  if (!existing) {
    initDefaults();
    return;
  }

  const beforeEntries = (entriesMap.value[habitId] || []).slice();

  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}:reset`;
  saveTokens.set(key, token);

  // Optimistic remove + reset UI.
  removeLocal(habitId, dateKey);
  initDefaults();
  emit('optimistic');

  try {
    await appApi.fetchApi(`/api/habits/${habitId}/entries/by-date/${dateKey}`, { method: 'DELETE' });
    if (saveTokens.get(key) !== token) return;
    emit('saved');
  } catch (err) {
    if (saveTokens.get(key) !== token) return;
    entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
    initDefaults();
    emit('optimistic');
    console.error('[HabitDayModal] failed to reset entry', err);
    toast?.add?.({ title: 'Reset failed', description: 'Could not reset this day. Your previous entry was restored.', color: 'error' });
  } finally {
    if (saveTokens.get(key) === token) saveTokens.delete(key);
  }
}

function buildDraftPayload(): { payload: HabitEntryInput; shouldClearEntry: boolean } | null {
  const config = props.habit?.currentConfig;
  if (!config || !props.date) return null;
  const basePayload: HabitEntryInput = {
    entryDate: props.date,
    valueNumber: undefined,
    valueCount: undefined,
    valueParts: undefined,
    note: undefined
  };

  if (trackingMode.value === 'boolean') {
    if (isOncePerDay.value) {
      basePayload.valueCount = oncePerDayStatus.value === 'done' ? 1 : 0;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    } else {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const clamped = Math.max(0, Math.min(999, Math.round(sum)));
      basePayload.valueCount = clamped;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    }
  } else if (config.measured) {
    const m = config.measured;
    if (m.category === 'time' && isTimePartsFormat.value) {
      const totalSeconds = total.value;
      basePayload.valueNumber = totalSeconds;
      basePayload.valueCount = null;
      basePayload.valueParts = secondsToParts(totalSeconds, m.timeFormat);
    } else if (m.category === 'count') {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const clamped = Math.max(0, Math.min(1_000_000, Math.round(sum)));
      basePayload.valueCount = clamped;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    } else {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const safe = isFinite(sum) ? sum : 0;
      basePayload.valueNumber = safe;
      basePayload.valueCount = null;
      basePayload.valueParts = undefined;
    }
  }

  const shouldClearEntry =
    !isOncePerDay.value
    && (
      (trackingMode.value === 'boolean' && (basePayload.valueCount ?? 0) <= 0)
      || (
        trackingMode.value === 'measured'
        && (
          (
            config.measured?.category === 'count'
            && (basePayload.valueCount ?? 0) <= 0
          )
          || (
            config.measured?.category !== 'count'
            && (basePayload.valueNumber ?? 0) <= 0
          )
        )
      )
    );

  return { payload: basePayload, shouldClearEntry };
}

function draftMatchesCurrentEntry(): boolean {
  const draft = buildDraftPayload();
  const existing = currentEntry.value;
  if (!draft) return true;
  if (draft.shouldClearEntry) return !existing;
  if (!existing) return false;

  return (draft.payload.valueCount ?? null) === (existing.valueCount ?? null)
    && (draft.payload.valueNumber ?? null) === (existing.valueNumber ?? null)
    && JSON.stringify(draft.payload.valueParts ?? null) === JSON.stringify(existing.valueParts ?? null);
}

function cancelMobileAutosave() {
  if (mobileAutosaveTimer) clearTimeout(mobileAutosaveTimer);
  mobileAutosaveTimer = null;
}

function scheduleMobileAutosave(delay = 500) {
  if (!props.mobile) return;
  cancelMobileAutosave();
  mobileAutosaveTimer = setTimeout(() => {
    mobileAutosaveTimer = null;
    void persistDraft();
  }, delay);
}

function flushMobileAutosave() {
  if (!mobileAutosaveTimer) return;
  cancelMobileAutosave();
  void persistDraft();
}

function updateSaving(delta: 1 | -1) {
  activeSaveCount = Math.max(0, activeSaveCount + delta);
  saving.value = activeSaveCount > 0;
}

async function persistDraft(options: { closeDrawer?: boolean } = {}) {
  const habit = props.habit;
  const dateKey = props.date;
  const draft = buildDraftPayload();
  if (!habit || !dateKey || !draft) return;

  cancelMobileAutosave();
  if (draftMatchesCurrentEntry()) {
    if (options.closeDrawer) emit('update:open', false);
    return;
  }
  if (props.mobile && saving.value) {
    scheduleMobileAutosave(150);
    if (options.closeDrawer) emit('update:open', false);
    return;
  }

  const habitId = habit.id;
  const beforeEntries = (entriesMap.value[habitId] || []).slice();
  const existing = currentEntry.value;
  const { payload: basePayload, shouldClearEntry } = draft;

  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}`;
  saveTokens.set(key, token);
  updateSaving(1);

  if (shouldClearEntry) {
    if (existing) {
      removeLocal(habitId, dateKey);
      noteChartEntry(habitId, dateKey);
      emit('optimistic');
    }

    showAnimation.value = false;
    if (options.closeDrawer) emit('update:open', false);

    try {
      await appApi.fetchApi(`/api/habits/${habitId}/entries/by-date/${dateKey}`, { method: 'DELETE' });
      if (saveTokens.get(key) !== token) return;
      emit('saved');
    } catch (err) {
      if (saveTokens.get(key) !== token) return;
      if (existing) {
        upsertLocal(existing);
        emit('optimistic');
      }
      console.error('[HabitDayModal] failed to clear empty entry', err);
      toast?.add?.({ title: 'Save failed', description: 'Could not clear this day. Your previous entry was restored.', color: 'error' });
    } finally {
      if (saveTokens.get(key) === token) saveTokens.delete(key);
      updateSaving(-1);
    }
    return;
  }

  // Build an optimistic entry for immediate UI feedback.
  const optimistic: HabitEntry = {
    id: existing?.id ?? `${habitId}:${dateKey}`,
    habitId,
    entryDate: dateKey,
    valueNumber: basePayload.valueNumber ?? null,
    valueCount: basePayload.valueCount ?? null,
    valueParts: basePayload.valueParts ?? null,
    note: basePayload.note ?? null,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  // Track the latest mutation for this habit/day to avoid stale rollback
  // clobbering a newer save if the modal is reopened quickly.
  upsertLocal(optimistic);
  noteChartEntry(habitId, dateKey);
  emit('optimistic');

  showAnimation.value = false;
  if (options.closeDrawer) emit('update:open', false);

  try {
    const saved = await appApi.fetchApi<HabitEntry>(`/api/habits/${habitId}/entries/by-date/${dateKey}`, {
      method: 'PUT',
      body: basePayload
    });

    if (saveTokens.get(key) !== token) return;

    if (saved) {
      upsertLocal(saved);
    } else {
      upsertLocal(optimistic);
    }

    emit('saved');
  } catch (err) {
    if (saveTokens.get(key) !== token) return;

    entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
    initDefaults();
    emit('optimistic');
    console.error('[HabitDayModal] failed to save entry', err);
    toast?.add?.({ title: 'Save failed', description: 'Could not save this entry. Your change was reverted.', color: 'error' });
  } finally {
    if (saveTokens.get(key) === token) saveTokens.delete(key);
    updateSaving(-1);
  }
}

function confirm() {
  void persistDraft({ closeDrawer: true });
}

watch(total, (value, previous) => {
  if (value === previous || isOncePerDay.value) return;
  scheduleMobileAutosave();
});
</script>

<template>
  <Teleport v-if="props.mobile" to="body">
    <Transition name="mobile-habit-sheet" @after-leave="emit('closed')">
      <div v-if="props.open" class="mobile-habit-sheet-layer" role="presentation" @click.self.stop.prevent="closeMobileSheet">
        <section
          ref="mobileSheetElement"
          class="mobile-habit-sheet"
          role="dialog"
          aria-modal="true"
          :aria-label="modalDescription"
          tabindex="-1"
          :style="{ '--mobile-sheet-drag-y': `${mobileSheetDragY}px` }"
        >
          <header class="mobile-habit-sheet-header">
            <div
              class="mobile-habit-sheet-handle"
              aria-hidden="true"
              @pointerdown="startMobileSheetDrag"
              @pointermove="moveMobileSheetDrag"
              @pointerup="finishMobileSheetDrag"
              @pointercancel="finishMobileSheetDrag"
            />
            <div class="flex min-h-12 items-center justify-center">
              <div class="flex min-w-0 touch-pan-x items-center justify-center">
                <UButton
                  icon="i-lucide-chevron-left"
                  size="xs"
                  color="neutral"
                  variant="link"
                  class="-mr-1 size-11 shrink-0 justify-center rounded-lg !border-0 !bg-transparent !ring-0 !text-white hover:!border-0 hover:!bg-transparent hover:!ring-0 active:!border-0 active:!bg-transparent active:!ring-0 disabled:!border-0 disabled:!bg-transparent disabled:!ring-0 disabled:!text-white/30 disabled:!opacity-100 focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-[-2px] focus-visible:!outline-white"
                  aria-label="Previous day"
                  :disabled="!canMoveBackward"
                  @click="moveDate(-1)"
                />
                <div class="min-w-0 px-0.5 text-center">
                  <p class="whitespace-nowrap text-[10px] font-bold uppercase leading-tight tracking-[0.14em] text-[color:var(--mobile-ledger-header-muted)]">{{ mobileWeekdayLabel }}</p>
                  <h2 class="text-balance font-display text-[15px] font-extrabold leading-tight text-white">{{ mobileCalendarDateLabel }}</h2>
                </div>
                <UButton
                  icon="i-lucide-chevron-right"
                  size="xs"
                  color="neutral"
                  variant="link"
                  class="-ml-1 size-11 shrink-0 justify-center rounded-lg !border-0 !bg-transparent !ring-0 !text-white hover:!border-0 hover:!bg-transparent hover:!ring-0 active:!border-0 active:!bg-transparent active:!ring-0 disabled:!border-0 disabled:!bg-transparent disabled:!ring-0 disabled:!text-white/30 disabled:!opacity-100 focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-[-2px] focus-visible:!outline-white"
                  aria-label="Next day"
                  :disabled="!canMoveForward"
                  @click="moveDate(1)"
                />
              </div>
            </div>
          </header>

          <div class="mobile-habit-sheet-heading">
            <h2>{{ habitTitle }}</h2>
            <p>{{ mobileGoalSummary }}</p>
            <button
              type="button"
              class="mobile-habit-clear-entry min-h-11 min-w-11"
              :disabled="saving || !currentEntry"
              aria-label="Clear entry"
              title="Clear entry"
              @click="clearMobileDay"
            ><UIcon name="i-solar-backspace-linear" class="size-6" /></button>
          </div>

          <template v-if="trackingMode === 'boolean' && isOncePerDay">
            <div
              v-if="mobileCadenceDays.length"
              class="mobile-habit-cadence"
              :data-days="mobileCadenceDays.length"
              :aria-label="mobileCadenceSummary"
            >
              <div aria-hidden="true">
                <span
                  v-for="day in mobileCadenceDays"
                  :key="day.date"
                  :data-state="day.state"
                  :data-current="day.date === props.date"
                />
              </div>
              <p>{{ mobileCadenceSummary }}</p>
            </div>

            <div class="mobile-habit-boolean-options" role="group" aria-label="Habit status">
              <button
                v-for="choice in mobileBooleanChoices"
                :key="choice.value"
                type="button"
                :data-selected="(Boolean(currentEntry) || oncePerDaySelectionTouched) && oncePerDayStatus === choice.value"
                :data-tone="choice.tone"
                @click="selectMobileBooleanState(choice.value)"
              >
                <UIcon :name="choice.icon" class="size-5" />
                <span>{{ choice.label }}</span>
              </button>
            </div>

            <div v-if="!mobileCadenceDays.length" class="mobile-habit-goal-progress" :data-tone="mobileProgressState.color">
              <p><span>{{ mobileProgressTitle }}</span><strong>{{ mobileProgressLabel }}</strong></p>
              <div><span :style="{ width: `${mobileProgress}%` }" /></div>
            </div>

          </template>

          <template v-else>
            <div class="mobile-habit-entry-control">
              <button
                type="button"
                aria-label="Decrease value"
                @pointerdown.prevent="startMobileStep(-1)"
                @pointerup="stopMobileStep"
                @pointercancel="stopMobileStep"
                @pointerleave="stopMobileStep"
              ><UIcon name="i-lucide-minus" class="size-4" /></button>
              <label class="mobile-habit-value-field">
                <TimePartsInput
                  v-if="isTimePartsFormat"
                  v-model="entriesParts[0]"
                  :format="measuredFormatLower"
                  align="center"
                />
                <UInput
                  v-else
                  v-model.number="entries[0]"
                  type="number"
                  :inputmode="trackingMode === 'boolean' || isCountCategory ? 'numeric' : 'decimal'"
                  :step="mobileStepAmount"
                  :min="0"
                  :max="1_000_000"
                  :ui="{ base: 'text-center tabular-nums' }"
                />
              </label>
              <button
                type="button"
                aria-label="Increase value"
                @pointerdown.prevent="startMobileStep(1)"
                @pointerup="stopMobileStep"
                @pointercancel="stopMobileStep"
                @pointerleave="stopMobileStep"
              ><UIcon name="i-lucide-plus" class="size-4" /></button>
            </div>

            <div class="mobile-habit-goal-progress" :data-tone="mobileProgressState.color">
              <p><span>{{ mobileProgressTitle }}</span><strong>{{ mobileProgressLabel }}</strong></p>
              <div><span :style="{ width: `${mobileProgress}%` }" /></div>
            </div>

          </template>

        </section>
      </div>
    </Transition>
  </Teleport>

  <UModal
    v-else
    :open="props.open"
    :dismissible="true"
    :title="habitTitle"
    :description="modalDescription"
    :content="{ onCloseAutoFocus: handleCloseAutoFocus }"
    :ui="{ overlay: 'z-[80]', content: 'max-w-lg z-[90] border-0 ring-0 shadow-none' }"
    @update:open="emit('update:open', $event)"
  >
	    <template #content>
	      <UCard :ui="{ root: 'border-0 ring-0 shadow-none', body: 'p-5 sm:p-6 space-y-5' }">
	        <!-- Header -->
	        <div class="flex items-start justify-between gap-3 border-b border-default/60 pb-4">
	          <div class="flex items-center gap-4 min-w-0">
	            <div class="flex flex-col items-center justify-center shrink-0 self-stretch">
	              <div class="app-soft-primary-surface inline-flex h-full flex-col items-center justify-center rounded-lg font-semibold tracking-tight px-4 py-4 h-full">
	                <div class="text-lg sm:text-xl leading-none">
	                  {{ dayMonthPillLabel || '--' }}
	                </div>
	                <div v-if="props.date === today" class="mt-1 text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] opacity-90 leading-none">
	                  TODAY
	                </div>
	              </div>
	            </div>
	            <div class="min-w-0">
	              <div class="flex items-center gap-2 min-w-0">
	                <h3 class="text-lg font-semibold text-default leading-tight truncate">
	                  {{ props.habit?.title || 'Habit' }}
	                </h3>
	              </div>

              <div v-if="goalSummary" class="mt-1 text-xs text-muted leading-snug truncate">
                {{ goalSummary }}
              </div>
            </div>
          </div>
          <div class="flex items-start gap-2 shrink-0">
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="emit('update:open', false)"
            />
          </div>
        </div>
	
	        <div
            class="rounded-lg border border-transparent bg-[color:var(--habit-modal-flat-bg)] overflow-hidden shadow-none"
          >
	          <div class="grid grid-cols-1 divide-y divide-[color:var(--habit-modal-divider)]">
			            <!-- Summary -->
			            <div class="p-7 flex flex-col items-center justify-center text-center">
			              <p class="font-semibold tracking-[2px] text-md text-left">
			                <span>{{ recordedSentenceParts.pre }}</span><span class="underline underline-offset-6 decoration-dotted decoration-primary/50">{{ recordedSentenceParts.title }}</span><span>{{ recordedSentenceParts.post }}</span>
			              </p>
			            </div>

			            <!-- Entries -->
			            <div
			              :class="[
			                'p-4',
			                'flex flex-col'
			              ]"
			            >
				              <div
				                v-if="trackingMode !== 'boolean' || !isOncePerDay"
				                class="flex items-center gap-2"
				              >
				                <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
				                  Entries
				                </div>
				              </div>
	                  
					            <template v-if="trackingMode === 'boolean'">
			                    <div v-if="isOncePerDay" class="flex-1 flex items-center justify-center">
			                      <UCheckbox v-model="oncePerDayDone" :ui="habitTickCheckboxUi" :icon="oncePerDayIcon">
			                        <template #label>
			                          <span class="text-sm text-default font-medium leading-none">
			                            {{ oncePerDayUiLabel }}
			                          </span>
			                        </template>
			                      </UCheckbox>
			                    </div>

		                    <div v-else class="flex-1 flex items-center justify-center">
		                      <div class="w-fit space-y-2 text-md">
		                        <div
		                          v-for="idx in entryIndices"
		                          :key="idx"
		                          class="flex items-center justify-center gap-2"
		                      >
	                        <UInput
	                          v-model.number="entries[idx]"
	                          type="number"
                          inputmode="numeric"
                          class="w-fit text-right tabular-nums"
                          :style="numberInputStyle(entries[idx])"
                          :min="0"
                          :max="999"
                        />
                        <span class="text-sm text-default truncate">
                          {{ timesLabelFor(entries[idx] ?? 0) }}
                        </span>
                        <UButton
                          v-if="entryCount > 1"
                          icon="i-lucide-x"
                          color="neutral"
                          variant="ghost"
                          size="xs"
	                          @click="removeEntry(idx)"
		                        />
		                      </div>

		                        <div class="pt-2">
		                          <div class="border-t border-default/40 pt-2">
		                            <div class="flex flex-col items-center gap-2">
		                              <UButton
		                                color="neutral"
		                                variant="ghost"
	                                size="sm"
	                                :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
	                                class="px-2"
	                                @click="addEntry"
	                              >
	                                + Add entry
	                              </UButton>
	                              <span v-if="entryCount >= MAX_ENTRIES_PER_DAY" class="text-xs text-muted">
	                                Max {{ MAX_ENTRIES_PER_DAY }}
	                              </span>
		                            </div>
		                          </div>
		                        </div>
		                      </div>
		                    </div>
					              </template>

				              <template v-else>
				                <div class="flex-1 flex items-center justify-center">
				                  <div class="w-fit space-y-2 text-md">
				                    <div
				                      v-for="idx in entryIndices"
			                      :key="idx"
		                      class="flex items-center justify-center gap-2"
		                    >
		                    <template v-if="isTimePartsFormat">
		                      <div class="flex items-center gap-2">
		                        <TimePartsInput
	                          v-model="entriesParts[idx]"
	                          :format="measuredFormatLower"
	                        />
	                      </div>
	                    </template>
		                    <template v-else>
		                      <UInput
		                        v-model.number="entries[idx]"
		                        type="number"
		                        :inputmode="isCountCategory ? 'numeric' : 'decimal'"
		                        class="w-fit text-right tabular-nums"
		                        :style="numberInputStyle(entries[idx])"
		                        :min="0"
		                        :max="1_000_000"
		                      />
	                      <span v-if="isCountCategory" class="text-sm text-default truncate">
	                        {{ countLabelFor(entries[idx] ?? 0) }}
	                      </span>
	                      <span v-else class="text-sm text-default truncate">{{ measuredUnit }}</span>
	                    </template>

	                    <UButton
	                      v-if="entryCount > 1"
	                      icon="i-lucide-x"
	                      color="neutral"
	                      variant="ghost"
	                      size="xs"
		                      @click="removeEntry(idx)"
			                    />
			                  </div>

				                    <div class="pt-2">
				                      <div class="border-t border-default/40 pt-2">
				                        <div class="flex flex-col items-center gap-2">
				                          <UButton
				                            v-if="trackingMode === 'measured'"
			                            color="neutral"
			                            variant="ghost"
			                            size="sm"
			                            :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
			                            class="px-2"
			                            @click="addEntry"
			                          >
			                            + Add entry
			                          </UButton>
			                          <span v-if="entryCount >= MAX_ENTRIES_PER_DAY" class="text-xs text-muted">
			                            Max {{ MAX_ENTRIES_PER_DAY }}
			                          </span>
			                        </div>
			                      </div>
			                    </div>
			                  </div>
			                </div>
			              </template>
		            </div>
		          </div>
	        </div>

	        <div class="flex items-center justify-end gap-2 pt-3">
	          <UButton color="neutral" variant="outline" class="app-soft-secondary-action" :disabled="saving" @click="reset">
	            Reset
	          </UButton>
	          <UButton color="neutral" variant="outline" class="app-soft-primary-action" :disabled="saving" @click="confirm">
	            Confirm
	          </UButton>
	        </div>
      </UCard>
    </template>
  </UModal>
</template>
