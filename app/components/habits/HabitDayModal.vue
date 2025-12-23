<script setup lang="ts">
		import { computed, ref, watch } from 'vue';
		import type { HabitEntry, Habit, HabitEntryInput } from '~~/lib/domain/habits';
		import { formatNumberTrim, formatTimePartsSmart, formatTimeSecondsSmart, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
		import { useHabitEntries } from '~/composables/useHabitEntries';
		import { todayKey } from '~/utils/dates';
		import { habitInsetCheckboxUi } from './habitCheckboxUi';

const props = defineProps<{
  open: boolean
  habit: Habit | null
  date: string | null
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'saved'): void
}>();

const saving = ref(false);
const toast = useToast();
const saveTokens = new Map<string, string>();
const MAX_ENTRIES_PER_DAY = 10;
const entries = ref<number[]>([0]);
const entriesParts = ref<Array<{ hh?: number; mm?: number; ss?: number }>>([{ hh: 0, mm: 0, ss: 0 }]);
const showAnimation = ref(false);
const today = computed(() => todayKey());
const dateInfo = computed(() => {
  if (!props.date) {
    return { weekday: '', monthName: '', dayNum: '', year: '' };
  }
  try {
    const [y, m, d] = props.date.split('-').map(n => Number.parseInt(n, 10));
    const dt = new Date(y || 1970, (m || 1) - 1, d || 1);
    return {
      weekday: dt.toLocaleDateString(undefined, { weekday: 'long' }),
      monthName: dt.toLocaleDateString(undefined, { month: 'long' }),
      dayNum: d ? String(d) : '',
      year: y ? String(y) : ''
    };
  } catch {
    return { weekday: '', monthName: '', dayNum: '', year: '' };
  }
});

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

const goalDirection = computed(() => props.habit?.currentConfig?.direction ?? 'at-least');
const trackingMode = computed(() => props.habit?.currentConfig?.trackingMode ?? 'boolean');
const isMeasured = computed(() => trackingMode.value === 'measured');
const isOncePerDay = computed(() => {
  const cfg = props.habit?.currentConfig;
  return cfg?.trackingMode === 'boolean' && Boolean(cfg.boolean?.oncePerDay);
});

const measuredUnit = computed(() => props.habit?.currentConfig?.measured?.goalUnit || props.habit?.currentConfig?.measured?.unit || '');
const measuredGoal = computed(() => props.habit?.currentConfig?.measured?.goalValue ?? 0);
const measuredFormat = computed(() => props.habit?.currentConfig?.measured?.timeFormat || null);
const measuredFormatLower = computed(() => (measuredFormat.value || '').toLowerCase());
const measuredCategory = computed(() => props.habit?.currentConfig?.measured?.category || null);
const isTimeCategory = computed(() => measuredCategory.value === 'time');
const isCountCategory = computed(() => measuredCategory.value === 'count');
const isTimePartsFormat = computed(() => {
  if (measuredCategory.value !== 'time') return false;
  const fmt = (measuredFormat.value || '').toLowerCase();
  return fmt === 'hh:mm:ss' || fmt === 'hh:mm' || fmt === 'mm:ss';
});

const { map: entriesMap, upsertLocal, removeLocal } = useHabitEntries();

const oncePerDayStatus = ref<'unreported' | 'done' | 'not-done'>('unreported');
const oncePerDayDone = computed<boolean>({
  get: () => oncePerDayStatus.value === 'done',
  set: (v) => {
    oncePerDayStatus.value = v ? 'done' : 'unreported';
  }
});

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

const formattedTotalForDisplay = computed(() => {
	  if (!isTimePartsFormat.value) {
	    if (!measuredUnit.value) return `${total.value}`;
	    // Only compact time units; keep other measured categories as "value unit".
	    if (isTimeCategory.value && (measuredFormatLower.value === 'minutes' || measuredFormatLower.value === 'hours')) {
	      return formatTimeValueShort(total.value, measuredUnit.value);
	    }
	    return `${total.value} ${measuredUnit.value}`;
	  }
	  return formatTimeSecondsSmart(total.value, measuredFormat.value || 'hh:mm:ss');
});

const entryCount = computed(() => isTimePartsFormat.value ? entriesParts.value.length : entries.value.length);
const entryIndices = computed(() => {
  const n = entryCount.value;
  return Array.from({ length: n }, (_, i) => n - 1 - i);
});

const isSingleDayCadence = computed(() => {
  const cfg = props.habit?.currentConfig;
  if (!cfg) return true;
  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    return cfg.boolean.interval === 1 && cfg.boolean.unit === 'day';
  }
  if (cfg.trackingMode === 'measured' && cfg.measured) {
    return cfg.measured.cadenceInterval === 1 && cfg.measured.cadenceUnit === 'day';
  }
  return true;
});

const recordedDidText = computed(() => {
  const cfg = props.habit?.currentConfig;
  if (!cfg) return '';

  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    if (cfg.boolean.oncePerDay) {
      if (oncePerDayStatus.value === 'done') return 'Done';
      if (oncePerDayStatus.value === 'not-done') return 'Not done';
      return 'Unreported';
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

	const recordedSentence = computed(() => {
	  const did = recordedDidText.value || '0';
	  const date = dayMonthLabel.value;
	  const hasDate = !!date;
	  const title = habitTitle.value;

		if (trackingMode.value === 'boolean' && isOncePerDay.value) {
		  if (oncePerDayStatus.value === 'done') {
		    return hasDate ? `${title} done on ${date}.` : `${title} done.`;
		  }
		  if (oncePerDayStatus.value === 'not-done') {
		    return hasDate ? `${title} not done on ${date}.` : `${title} not done.`;
		  }
		  return hasDate ? `${title} not reported on ${date}.` : `${title} not reported.`;
		}

		if (trackingMode.value === 'boolean') {
		  const actual = Math.max(0, Math.round(Number(total.value) || 0));
		  if (actual === 0) {
		    return hasDate ? `No ${title} recorded on ${date}.` : `No ${title} recorded.`;
		  }
		  const timesLabel = actual === 1 ? 'time' : 'times';
		  return hasDate ? `${title} ${actual} ${timesLabel} on ${date}.` : `${title} ${actual} ${timesLabel}.`;
		}

	// Measured
	if (!did || total.value <= 0) {
	  return hasDate ? `No ${title} recorded on ${date}.` : `No ${title} recorded.`;
	}
	return hasDate ? `${did} of ${title} on ${date}.` : `${did} of ${title}.`;
});

	const goalSummary = computed(() => {
	  const cfg = props.habit?.currentConfig;
	  if (!cfg) return '';

	  const dirText = goalDirection.value === 'at-least' ? 'At least' : 'Limit to';

	  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
	    const count = cfg.boolean.count ?? 1;
	    const unit = cfg.boolean.unit;
	    const interval = cfg.boolean.interval ?? 1;
    const unitLabel = interval > 1 ? `${interval} ${unit}s` : unit;
    return `${dirText} ${count} time${count === 1 ? '' : 's'} / ${unitLabel}`;
  }

	  if (cfg.trackingMode === 'measured' && cfg.measured) {
	    const m = cfg.measured;
	    const cadenceUnit = m.cadenceUnit;
	    const cadence = m.cadenceInterval > 1 ? `${m.cadenceInterval} ${cadenceUnit}s` : cadenceUnit;

	    let goalText = '';
	    if (m.category === 'time') {
	      if (m.goalParts) {
	        goalText = formatTimePartsSmart(m.goalParts, m.timeFormat);
	      } else if (m.goalValue != null) {
	        goalText = formatTimeValueShort(m.goalValue, m.goalUnit || m.unit || '');
	      }
	    } else if (m.goalValue != null) {
	      goalText = `${m.goalValue} ${m.goalUnit || m.unit || ''}`.trim();
	    } else {
	      goalText = 'Goal not set';
	    }
	    return `${dirText} ${goalText} every ${cadence}`;
	  }

  return '';
});

watch(() => props.open, (v) => {
  if (v) initDefaults();
});

function initDefaults() {
  showAnimation.value = false;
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
        oncePerDayStatus.value = 'unreported';
      }
      entries.value = [0];
      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
      return;
    }

    oncePerDayStatus.value = 'unreported';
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
  const nextList = beforeEntries.filter((e) => e.entryDate !== dateKey);

  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}:reset`;
  saveTokens.set(key, token);

  // Optimistic remove + reset UI.
  entriesMap.value = { ...entriesMap.value, [habitId]: nextList };
  initDefaults();

  try {
    await $fetch(`/api/habits/${habitId}/entries/${existing.id}`, { method: 'DELETE' });
    if (saveTokens.get(key) !== token) return;
    emit('saved');
  } catch (err) {
    if (saveTokens.get(key) !== token) return;
    entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
    initDefaults();
    console.error('[HabitDayModal] failed to reset entry', err);
    toast?.add?.({ title: 'Reset failed', description: 'Could not reset this day. Your previous entry was restored.', color: 'error' });
  } finally {
    if (saveTokens.get(key) === token) saveTokens.delete(key);
  }
}

async function confirm() {
  if (!props.habit || !props.date) return;
  if (saving.value) return;

  const habit = props.habit;
  const dateKey = props.date;
  const config = habit.currentConfig;
  if (!config) return;

  saving.value = true;

  const habitId = habit.id;
  const beforeEntries = (entriesMap.value[habitId] || []).slice();
  const existing = currentEntry.value;

  if (trackingMode.value === 'boolean' && isOncePerDay.value && oncePerDayStatus.value === 'unreported') {
    const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const key = `${habitId}:${dateKey}`;
    saveTokens.set(key, token);

    if (existing) {
      removeLocal(habitId, dateKey);
    }

    // Close immediately; persistence continues in background.
    showAnimation.value = false;
    emit('update:open', false);
    saving.value = false;

    if (!existing) {
      return;
    }

    void (async () => {
      try {
        await $fetch(`/api/habits/${habitId}/entries/${existing.id}`, { method: 'DELETE' });
        if (saveTokens.get(key) !== token) return;
        emit('saved');
      } catch (err) {
        if (saveTokens.get(key) !== token) return;
        entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
        console.error('[HabitDayModal] failed to clear entry', err);
        toast?.add?.({ title: 'Save failed', description: 'Could not clear this day. Your previous entry was restored.', color: 'error' });
      } finally {
        if (saveTokens.get(key) === token) saveTokens.delete(key);
      }
    })();

    return;
  }

  const basePayload: HabitEntryInput = {
    entryDate: dateKey,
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
  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}`;
  saveTokens.set(key, token);

  upsertLocal(optimistic);

  // Close immediately; persistence continues in background.
  showAnimation.value = false;
  emit('update:open', false);
  saving.value = false;

  void (async () => {
    try {
      let saved: HabitEntry | null = null;
      if (existing) {
        saved = await $fetch<HabitEntry>(`/api/habits/${habitId}/entries/${existing.id}`, {
          method: 'PUT',
          body: basePayload
        });
      } else {
        saved = await $fetch<HabitEntry>(`/api/habits/${habitId}/entries`, {
          method: 'POST',
          body: basePayload
        });
      }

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
      console.error('[HabitDayModal] failed to save entry', err);
      toast?.add?.({ title: 'Save failed', description: 'Could not save this entry. Your change was reverted.', color: 'error' });
    } finally {
      if (saveTokens.get(key) === token) saveTokens.delete(key);
    }
  })();
}
</script>

<template>
  <UModal
    :open="props.open"
    :dismissible="true"
    @update:open="emit('update:open', $event)"
    :ui="{ overlay: 'z-[80]', content: 'max-w-xl z-[90]' }"
  >
	    <template #content>
	      <UCard :ui="{ body: 'p-5 sm:p-6 space-y-5' }">
	        <!-- Header -->
	        <div class="flex items-start justify-between gap-3 border-b border-default/60 pb-4">
	          <div class="flex items-center gap-4 min-w-0">
	            <div class="flex flex-col items-center justify-center shrink-0 self-stretch">
	              <div class="inline-flex h-full flex-col items-center justify-center rounded-lg bg-primary text-white font-semibold tracking-tight px-4 py-4 h-full">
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
	
	        <div class="rounded-lg border border-default/60 overflow-hidden">
	          <div class="grid grid-cols-1 sm:grid-cols-2 sm:divide-x sm:divide-default/60">
		            <!-- Summary -->
		            <div class="p-8 bg-muted/20 dark:bg-muted/10 flex flex-col items-center justify-center text-center">
		              <p class="font-semibold tracking-[2px] text-md text-left">
		                {{ recordedSentence }}
		              </p>
		            </div>

	            <!-- Entries -->
	            <div class="p-4 sm:p-5">
	              <div class="flex items-center justify-between gap-2">
	                <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Entries</div>
	                <div
                    v-if="(trackingMode === 'measured' || (trackingMode === 'boolean' && !isOncePerDay)) && entryCount > 1"
                    class="text-xs text-muted"
                  >
	                  {{ entryCount }}
	                </div>
	              </div>

			              <template v-if="trackingMode === 'boolean'">
	                    <div v-if="isOncePerDay" class="mt-3 space-y-3">
	                      <div class="flex items-center justify-between gap-4 flex-wrap">
	                        <UCheckbox v-model="oncePerDayDone" label="Done" :ui="habitInsetCheckboxUi" />
	                        <div v-if="!oncePerDayDone" class="flex items-center gap-2">
	                          <span class="text-xs text-muted">When unchecked:</span>
	                          <URadioGroup
	                            v-model="oncePerDayStatus"
	                            orientation="horizontal"
	                            :items="[
	                              { label: 'Unreported', value: 'unreported' },
	                              { label: 'Not done', value: 'not-done' }
	                            ]"
	                            :ui="{
	                              root: 'flex items-center gap-2',
	                              fieldset: 'flex items-center gap-3',
	                              item: 'flex items-center gap-1.5',
	                              wrapper: 'text-xs',
	                              label: 'text-xs text-default'
	                            }"
	                          />
	                        </div>
	                      </div>
	                    </div>

                    <div v-else class="mt-3 space-y-2 text-md">
                      <div
                        v-for="idx in entryIndices"
                        :key="idx"
                        class="flex items-center gap-2"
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

                      <div class="pt-1">
                        <div class="border-t border-default/40 pt-2">
                          <div class="flex items-center justify-between gap-3">
                            <UButton
                              color="neutral"
                              variant="ghost"
                              size="sm"
                              :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
                              class="-ml-2 px-2"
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
			              </template>

		              <template v-else>
		                <div class="mt-3 space-y-2 text-md">
		                  <div
		                    v-for="idx in entryIndices"
		                    :key="idx"
	                    class="flex items-center gap-2"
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

	                  <div class="pt-1">
	                    <div class="border-t border-default/40 pt-2">
	                      <div class="flex items-center justify-between gap-3">
	                        <UButton
	                          v-if="trackingMode === 'measured'"
	                          color="neutral"
	                          variant="ghost"
	                          size="sm"
	                          :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
	                          class="-ml-2 px-2"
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
	              </template>
	            </div>
	          </div>
	        </div>

	        <div class="flex items-center justify-end gap-2 pt-3">
	          <UButton color="neutral" variant="ghost" :disabled="saving" @click="reset">
	            Reset
	          </UButton>
	          <UButton color="primary" @click="confirm">
	            Confirm
	          </UButton>
	        </div>
      </UCard>
    </template>
  </UModal>
</template>
