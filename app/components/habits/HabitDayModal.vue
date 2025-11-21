<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import type { HabitV2 } from '~/lib/domain/habits';

const props = defineProps<{
  open: boolean
  habit: HabitV2 | null
  date: string | null
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'saved'): void
}>();

// TODO: hook into real entries API
const saving = ref(false);
const entries = ref<number[]>([0]);
const showAnimation = ref(false);

const goalDirection = computed(() => props.habit?.currentConfig?.direction ?? 'at-least');
const trackingMode = computed(() => props.habit?.currentConfig?.trackingMode ?? 'boolean');
const isMeasured = computed(() => trackingMode.value === 'measured');

const measuredUnit = computed(() => props.habit?.currentConfig?.measured?.goalUnit || props.habit?.currentConfig?.measured?.unit || '');
const measuredGoal = computed(() => props.habit?.currentConfig?.measured?.goalValue ?? null);

watch(() => props.open, (v) => {
  if (v) initDefaults();
});

function initDefaults() {
  showAnimation.value = false;
  if (trackingMode.value === 'boolean') {
    const dir = goalDirection.value;
    entries.value = [dir === 'at-most' ? 0 : 1];
  } else {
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
    // TODO: call real save API
    await new Promise((r) => setTimeout(r, 150));
    showAnimation.value = true; // pretend goal satisfied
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
  <UModal :open="props.open" @close="emit('update:open', false)" :ui="{ content: 'max-w-lg' }">
    <template #body>
      <div class="flex items-center justify-between gap-2 pb-3">
        <div class="text-sm text-muted">{{ props.date }}</div>
        <div class="text-base font-semibold text-center flex-1 truncate">{{ props.habit?.title }}</div>
        <UButton icon="i-lucide-x" color="neutral" variant="ghost" size="sm" @click="emit('update:open', false)" />
      </div>

      <UCard class="space-y-4">
        <!-- Show Entry -->
        <div class="rounded-md border border-default/60 bg-default/40 p-3 flex items-baseline justify-between">
          <div class="text-sm text-muted">Recorded</div>
          <div class="text-lg font-semibold text-default">{{ total }} <span v-if="isMeasured && measuredUnit">{{ measuredUnit }}</span></div>
        </div>

        <!-- Log Entry -->
        <div class="space-y-3">
          <div class="text-sm font-medium text-default">Log entry</div>

          <template v-if="trackingMode === 'boolean'">
            <div class="flex items-center gap-3">
              <div class="text-sm text-default">Completed</div>
              <UInput v-model.number="entries[0]" type="number" inputmode="numeric" class="w-20" :min="0" :max="99" />
              <div class="text-sm text-default">time(s) today</div>
            </div>
          </template>

          <template v-else>
            <div class="space-y-2">
              <div v-for="(entry, idx) in entries" :key="idx" class="flex items-center gap-2">
                <UInput v-model.number="entries[idx]" type="number" inputmode="decimal" class="w-24" :min="0" :max="1_000_000" />
                <span class="text-sm text-default">{{ measuredUnit }}</span>
                <UButton v-if="entries.length > 1" icon="i-lucide-x" color="neutral" variant="ghost" size="xs" @click="removeEntry(idx)" />
              </div>
              <div class="flex gap-2">
                <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-plus" @click="addEntry">Add another entry</UButton>
              </div>
            </div>
          </template>

          <div class="flex items-center gap-2 pt-2">
            <UButton color="neutral" variant="ghost" :disabled="saving" @click="reset">Reset</UButton>
            <UButton color="primary" :loading="saving" @click="confirm">Confirm</UButton>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>
</template>
