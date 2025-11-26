<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import type { HabitEntry, Habit, HabitEntryInput } from '~~/lib/domain/habits';
import { didHabitPeriodBecomeSatisfied } from '~~/lib/domain/habitProgress';
import { useHabitEntries } from '~/composables/useHabitEntries';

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
    :ui="{ overlay: 'z-[80]', content: 'max-w-lg z-[90]' }"
  >
    <template #content>
      <UCard>
        <!-- Header -->
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-default/60">
          <div class="text-sm text-muted">{{ props.date }}</div>
          <div class="text-base font-semibold text-center flex-1 truncate">
            {{ props.habit?.title }}
          </div>
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            size="sm"
            @click="emit('update:open', false)"
          />
        </div>

        <div class="pt-4 space-y-4">
          <!-- Show Entry -->
          <div
            class="rounded-md border border-default/60 bg-default/40 p-3 flex items-baseline justify-between"
          >
            <div class="text-sm text-muted">Recorded</div>
            <div class="text-lg font-semibold text-default">
              {{ total }}
              <span v-if="isMeasured && measuredUnit">
                {{ ' ' }}
                {{ measuredUnit }}
              </span>
            </div>
          </div>

          <!-- Log Entry -->
          <div class="space-y-3">
            <div class="text-sm font-medium text-default">Log entry</div>

            <template v-if="trackingMode === 'boolean'">
              <div class="flex items-center gap-3">
                <div class="text-sm text-default">Completed</div>
                <UInput
                  v-model.number="entries[0]"
                  type="number"
                  inputmode="numeric"
                  class="w-20 text-right"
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
                  class="flex items-center gap-2"
                >
                  <UInput
                    v-model.number="entries[idx]"
                    type="number"
                    inputmode="decimal"
                    class="w-24 text-right"
                    :min="0"
                    :max="1_000_000"
                  />
                  <span class="text-sm text-default">{{ measuredUnit }}</span>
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
        </div>
      </UCard>
    </template>
  </UModal>
</template>
