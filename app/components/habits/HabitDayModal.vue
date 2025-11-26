<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import type { HabitEntry, Habit, HabitEntryInput } from '~~/lib/domain/habits';
import { didHabitPeriodBecomeSatisfied, getHabitDayTileState } from '~~/lib/domain/habitProgress';
import { useHabitEntries } from '~/composables/useHabitEntries';
import { todayKey } from '~/utils/dates';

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
const entries = ref<number[]>([0]);
const showAnimation = ref(false);
const today = computed(() => todayKey());

const goalDirection = computed(() => props.habit?.currentConfig?.direction ?? 'at-least');
const trackingMode = computed(() => props.habit?.currentConfig?.trackingMode ?? 'boolean');
const isMeasured = computed(() => trackingMode.value === 'measured');

const measuredUnit = computed(() => props.habit?.currentConfig?.measured?.goalUnit || props.habit?.currentConfig?.measured?.unit || '');
const measuredGoal = computed(() => props.habit?.currentConfig?.measured?.goalValue ?? null);

const { map: entriesMap, upsertLocal } = useHabitEntries();

const currentEntry = computed<HabitEntry | null>(() => {
  if (!props.habit || !props.date) return null;
  const list = entriesMap.value[props.habit.id] || [];
  return list.find((e) => e.entryDate === props.date) || null;
});

const tileState = computed(() => {
  if (!props.habit || !props.date) return null;
  return getHabitDayTileState(props.habit, currentEntry.value || undefined, props.date, today.value);
});

const statusChip = computed(() => {
  if (!tileState.value) return { label: 'Not available', color: 'neutral', dot: 'var(--ui-color-neutral-500)' };
  const direction = goalDirection.value;
  const map: Record<string, { label: string; color: 'neutral' | 'success' | 'warning' | 'danger'; dot: string }> = {
    success: { label: 'Goal met', color: 'success', dot: 'var(--ui-success)' },
    warning: { label: 'In progress', color: 'warning', dot: 'var(--ui-warning)' },
    error: { label: direction === 'at-most' ? 'Over limit' : 'Below goal', color: 'danger', dot: 'var(--ui-danger)' },
    neutral: { label: 'Not logged', color: 'neutral', dot: 'var(--ui-color-neutral-500)' }
  };
  return map[tileState.value.color] || map.neutral;
});

const formattedDate = computed(() => {
  if (!props.date) return '';
  const d = new Date(props.date + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
});

function formatTimeParts(parts?: { hh?: number; mm?: number; ss?: number }) {
  if (!parts) return '';
  const hh = String(parts.hh ?? 0).padStart(2, '0');
  const mm = String(parts.mm ?? 0).padStart(2, '0');
  const ss = String(parts.ss ?? 0).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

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
    if (m.goalParts) {
      goalText = formatTimeParts(m.goalParts);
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
    return;
  }
  const existing = currentEntry.value;
  if (trackingMode.value === 'boolean') {
    if (existing && existing.valueCount != null) {
      entries.value = [existing.valueCount];
      return;
    }
    const dir = goalDirection.value;
    const cfg = props.habit.currentConfig?.boolean;
    const goal = cfg?.count ?? 1;
    entries.value = [dir === 'at-most' ? 0 : goal];
  } else {
    const m = props.habit.currentConfig?.measured;
    if (existing && m) {
      // For now we aggregate measured values as a single numeric.
      // valueNumber is the primary source; valueCount may be used for count-style measured habits.
      const base =
        m.category === 'count'
          ? existing.valueCount ?? 0
          : existing.valueNumber ?? 0;
      entries.value = [base];
      return;
    }
    const dir = goalDirection.value;
    const g = measuredGoal.value ?? 0;
    entries.value = [dir === 'at-most' ? 0 : g];
  }
}

const total = computed(() => entries.value.reduce((a, b) => a + (Number(b) || 0), 0));

function addEntry() {
  entries.value = [...entries.value, entries.value[0] ?? 0];
}
function removeEntry(idx: number) {
  if (entries.value.length <= 1) return;
  const next = [...entries.value];
  next.splice(idx, 1);
  entries.value = next;
}
function reset() {
  initDefaults();
}

async function confirm() {
  if (!props.habit || !props.date) return;
  saving.value = true;
  showAnimation.value = false;
  try {
    const habit = props.habit;
    const dateKey = props.date;
    const config = habit.currentConfig;
    if (!config) {
      return;
    }

    const habitId = habit.id;
    const beforeEntries = (entriesMap.value[habitId] || []).slice();

    const basePayload: HabitEntryInput = {
      entryDate: dateKey,
      valueNumber: undefined,
      valueCount: undefined,
      valueParts: undefined,
      note: undefined
    };

    if (trackingMode.value === 'boolean') {
      const raw = Number(entries.value[0] ?? 0);
      const clamped = Math.max(0, Math.min(999, Math.round(raw)));
      basePayload.valueCount = clamped;
      basePayload.valueNumber = null;
    } else if (config.measured) {
      const m = config.measured;
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      if (m.category === 'count') {
        const clamped = Math.max(0, Math.min(1_000_000, Math.round(sum)));
        basePayload.valueCount = clamped;
        basePayload.valueNumber = null;
      } else {
        const safe = isFinite(sum) ? sum : 0;
        basePayload.valueNumber = safe;
        basePayload.valueCount = null;
      }
    }

    const existing = currentEntry.value;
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

    if (saved) {
      upsertLocal(saved);
    }

    const afterEntries = (entriesMap.value[habitId] || []).slice();
    if (didHabitPeriodBecomeSatisfied(habit, beforeEntries, afterEntries, dateKey)) {
      showAnimation.value = true;
    }

    emit('saved');
  } finally {
    saving.value = false;
    emit('update:open', false);
    await nextTick();
    showAnimation.value = false;
  }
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
        <div class="flex items-start justify-between gap-3 pb-4 border-b border-default/60">
          <div class="min-w-0 space-y-1">
            <div class="text-xs uppercase tracking-[0.14em] text-muted">Selected date</div>
            <div class="text-base font-semibold text-default leading-tight">
              {{ formattedDate }}
            </div>
            <div v-if="goalSummary" class="text-xs text-muted leading-snug">
              {{ goalSummary }}
            </div>
          </div>
          <div class="flex items-start gap-2 shrink-0">
            <UBadge
              :color="statusChip.color"
              variant="soft"
              size="md"
              :ui="{
                base: 'inline-flex items-center gap-2',
                rounded: 'rounded-full',
                padding: 'px-3 py-1.5',
                font: 'font-medium'
              }"
            >
              <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: statusChip.dot }" />
              <span>{{ statusChip.label }}</span>
            </UBadge>
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="emit('update:open', false)"
            />
          </div>
        </div>

        <!-- Recorded summary -->
        <div
          class="rounded-lg border border-default/60 bg-default/40 p-4 flex items-center justify-between gap-3"
        >
          <div class="space-y-1">
            <div class="text-xs uppercase tracking-[0.12em] text-muted">Recorded</div>
            <div class="text-xl font-semibold text-default leading-tight">
              {{ total }}
              <span v-if="isMeasured && measuredUnit" class="text-sm font-medium text-muted">
                {{ measuredUnit }}
              </span>
            </div>
          </div>
          <div
            v-if="isMeasured && entries.length > 1"
            class="text-xs text-muted"
          >
            {{ entries.length }} entries
          </div>
        </div>

        <!-- Log Entry -->
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-sm font-medium text-default">Log entry</div>
            <div class="text-xs text-muted" v-if="isMeasured">Auto‑sums multiple entries</div>
          </div>

          <template v-if="trackingMode === 'boolean'">
            <div class="flex items-center gap-3">
              <div class="text-sm text-default">Completed</div>
              <UInput
                v-model.number="entries[0]"
                type="number"
                inputmode="numeric"
                class="w-24 text-right"
                :min="0"
                :max="99"
              />
              <div class="text-sm text-default">time(s) today</div>
            </div>
          </template>

          <template v-else>
            <div class="space-y-2">
              <div
                v-for="(entry, idx) in entries"
                :key="idx"
                class="flex items-center gap-3"
              >
                <div class="text-xs text-muted w-10 text-right">
                  #{{ idx + 1 }}
                </div>
                <UInput
                  v-model.number="entries[idx]"
                  type="number"
                  inputmode="decimal"
                  class="w-28 text-right"
                  :min="0"
                  :max="1_000_000"
                />
                <span class="text-sm text-default truncate">{{ measuredUnit }}</span>
                <UButton
                  v-if="entries.length > 1"
                  icon="i-lucide-x"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  @click="removeEntry(idx)"
                />
              </div>
              <div class="flex gap-2">
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  icon="i-lucide-plus"
                  @click="addEntry"
                >
                  Add another entry
                </UButton>
              </div>
            </div>
          </template>

          <div class="flex items-center justify-end gap-2 pt-2">
            <UButton color="neutral" variant="ghost" :disabled="saving" @click="reset">
              Reset
            </UButton>
            <UButton color="primary" :loading="saving" @click="confirm">
              Confirm
            </UButton>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>
</template>
