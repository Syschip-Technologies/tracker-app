<script setup lang="ts">

const emit = defineEmits<{
  'add-habit': []
}>();

const { isOpen, close, open, activeHabits, archivedHabits, addHabit, reorderHabits } = useHabitsManager();

const draggedIndex = ref<number | null>(null);

const handleDragStart = (index: number) => {
  draggedIndex.value = index;
};

const handleDragOver = (event: DragEvent) => {
  event.preventDefault();
};

const handleDrop = (index: number) => {
  if (draggedIndex.value !== null && draggedIndex.value !== index) {
    reorderHabits(draggedIndex.value, index);
  }
  draggedIndex.value = null;
};

const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => {
    if (value) {
      open();
    } else {
      close();
    }
  }
});

const handleAddHabit = () => {
  if (import.meta.client) console.debug('[Habits] Add Habit clicked');
  // Delegate opening to layout to avoid modal stacking quirks
  emit('add-habit');
  if (import.meta.client) {
    window.dispatchEvent(new CustomEvent('habits:add-habit'));
  }
};


const handleEditHabit = (habit: any, index: number) => {
  // TODO: Implement edit functionality
  console.log('Edit habit:', habit, index);
};

const handleDeleteHabit = (index: number) => {
  activeHabits.value.splice(index, 1);
};

const getFrequencyLabel = (frequency: any) => {
  const count = frequency.count;
  const interval = frequency.interval;
  const unit = frequency.unit;

  if (count === 1 && interval === 1 && unit === 'day') return 'Daily';
  if (count === 1 && interval === 1 && unit === 'week') return 'Weekly';
  if (count === 1 && interval === 2 && unit === 'week') return 'Fortnightly';

  return `${count}x/${interval === 1 ? unit : interval + ' ' + unit + 's'}`;
};

function normalizeDirection(dir: any): 'at-least' | 'at-most' | null {
  if (!dir) return null;
  const d = String(dir).toLowerCase().replace(/_/g, '-').trim();
  if (['at-least', 'least', 'min', 'minimum', '>='].includes(d)) return 'at-least';
  if (['at-most', 'most', 'max', 'maximum', '<='].includes(d)) return 'at-most';
  return null;
}

function displayMeasurement(tracking: any) {
  // Back-compat for old shape: tracking.goal
  const goal = tracking?.measurement?.goal || tracking?.goal;
  const category = tracking?.measurement?.category;
  if (goal && goal.value && goal.unit) {
    const dir = normalizeDirection(goal.direction) || 'at-least';
    return `${dir === 'at-least' ? 'At least' : 'At most'} ${goal.value} ${goal.unit}`;
  }
  if (category === 'count') {
    const cfg = tracking?.measurement?.count;
    if (cfg) {
      const label = cfg.amount === 1 ? (cfg.labels?.singular || 'time') : (cfg.labels?.plural || 'times');
      const period = cfg.interval === 1 ? cfg.unit : `${cfg.interval} ${cfg.unit}s`;
      return `${cfg.amount} ${label} / ${period}`;
    }
  }
  return 'Measured';
}
</script>

<template>
  <UModal v-model:open="modalOpen" size="xl" :ui="{ content: 'max-w-3xl' }">
    <template #content>
      <UCard>
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold tracking-tight text-default">Habit Manager</h2>
          <UButton color="primary" icon="i-lucide-plus" class="shrink-0" @click="handleAddHabit">
            Add Habit
          </UButton>
        </div>

        <div class="mt-6 space-y-6">
          <section class="mb-8">
            <header class="flex items-center justify-between mb-4">
              <h3 class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Active Habits</h3>
            </header>
            <div v-if="activeHabits.length === 0" class="rounded-lg border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
              No Active Habits created
            </div>
            <ul v-else class="rounded-lg border border-default/60 bg-default/40 divide-y divide-default/60">
              <li
                v-for="(habit, idx) in activeHabits"
                :key="idx"
                class="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-default/20 transition-colors"
                draggable="true"
                @dragstart="handleDragStart(idx)"
                @dragover="handleDragOver"
                @drop="handleDrop(idx)"
              >
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <UIcon name="i-lucide-grip-vertical" class="text-muted cursor-grab hover:text-default shrink-0 transition-colors" />
                  <div class="text-default font-medium truncate flex-1">{{ habit.title }}</div>
                  <div class="flex items-center gap-2 text-xs text-muted shrink-0">
                    <template v-if="habit.tracking?.mode === 'boolean' && habit.tracking?.direction">
                      <span>{{ normalizeDirection(habit.tracking.direction) === 'at-least' ? 'At least' : 'At most' }}</span>
                      <span>·</span>
                    </template>
                    <span>{{ getFrequencyLabel(habit.frequency) }}</span>
                    <span>·</span>
                    <span>Start {{ habit.startDate }}</span>
                    <template v-if="habit.endDate">
                      <span>·</span>
                      <span>End {{ habit.endDate }}</span>
                    </template>
                    <template v-if="habit.tracking.mode === 'measured'">
                      <span>·</span>
                      <span>{{ displayMeasurement(habit.tracking) }}</span>
                    </template>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <UDropdownMenu :items="[[{ label: 'Edit', icon: 'i-lucide-pencil', click: () => handleEditHabit(habit, idx) }, { label: 'Delete', icon: 'i-lucide-trash-2', click: () => handleDeleteHabit(idx) }]]">
                    <UButton icon="i-lucide-more-vertical" color="neutral" variant="ghost" size="sm" />
                  </UDropdownMenu>
                </div>
              </li>
            </ul>
          </section>

          <section class="space-y-2">
            <UCollapsible class="flex flex-col gap-2">
              <template #default="{ open }">
                <UButton
                  color="neutral"
                  variant="ghost"
                  class="justify-start px-0 hover:bg-transparent"
                  :trailing-icon="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                >
                  <h3 class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Archived Habits</h3>
                </UButton>
              </template>

              <template #content>
                <div v-if="archivedHabits.length === 0" class="rounded-lg border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
                  No Archived Habits
                </div>
                <ul v-else class="rounded-lg border border-default/60 bg-default/40 divide-y divide-default/60">
                  <li v-for="(habit, idx) in archivedHabits" :key="idx" class="px-4 py-3 flex items-center justify-between gap-2">
                    <div class="text-default">{{ habit.title }}</div>
                  </li>
                </ul>
              </template>
            </UCollapsible>
          </section>
        </div>
      </UCard>
    </template>
  </UModal>

  <!-- Add Habit Modal rendered at layout level -->
</template>
