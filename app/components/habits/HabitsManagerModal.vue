<script setup lang="ts">

const emit = defineEmits<{
  'add-habit': []
}>();

const { isOpen, close, open, activeHabits, archivedHabits, addHabit, reorderHabits, removeHabit } = useHabitsManager();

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

const toast = useToast();
const handleDeleteHabit = async (habit: any) => {
  try {
    await removeHabit(habit.id);
    toast.add({ title: 'Habit deleted', color: 'success' });
  } catch (e: any) {
    toast.add({ title: 'Delete failed', description: e?.data ?? e?.message ?? String(e), color: 'error' });
  }
}

const getFrequencyLabel = (habit: any) => {
  const cfg = habit.currentConfig;
  if (!cfg) return '';
  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    const count = cfg.boolean.count;
    const interval = cfg.boolean.interval;
    const unit = cfg.boolean.unit;
    if (count === 1 && interval === 1 && unit === 'day') return 'Daily';
    if (count === 1 && interval === 1 && unit === 'week') return 'Weekly';
    if (count === 1 && interval === 2 && unit === 'week') return 'Fortnightly';
    return `${count}x/${interval === 1 ? unit : interval + ' ' + unit + 's'}`;
  }
  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const interval = cfg.measured.cadenceInterval;
    const unit = cfg.measured.cadenceUnit;
    return `Every ${interval} ${unit}${interval > 1 ? 's' : ''}`;
  }
  return '';
};

function normalizeDirection(dir: any): 'at-least' | 'at-most' | null {
  if (!dir) return null;
  const d = String(dir).toLowerCase().replace(/_/g, '-').trim();
  if (['at-least', 'least', 'min', 'minimum', '>='].includes(d)) return 'at-least';
  if (['at-most', 'most', 'max', 'maximum', '<='].includes(d)) return 'at-most';
  return null;
}

function displayMeasurement(habit: any) {
  const cfg = habit.currentConfig;
  if (!cfg || cfg.trackingMode !== 'measured' || !cfg.measured) return '';
  const m = cfg.measured;
  const dir = normalizeDirection(cfg.direction) || 'at-least';
  if (m.goalValue && (m.goalUnit || m.unit)) {
    return `${dir === 'at-least' ? 'At least' : 'At most'} ${m.goalValue} ${(m.goalUnit || m.unit)}`;
  }
  if (m.category === 'count' && m.everyCount) {
    const label = m.everyCount === 1 ? (m.countLabelSingular || 'time') : (m.countLabelPlural || 'times');
    const period = m.cadenceInterval === 1 ? m.cadenceUnit : `${m.cadenceInterval} ${m.cadenceUnit}s`;
    return `${m.everyCount} ${label} / ${period}`;
  }
  return `${m.category}`;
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
                :key="habit.id || idx"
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
                    <template v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig?.direction">
                      <span>{{ normalizeDirection(habit.currentConfig.direction) === 'at-least' ? 'At least' : 'At most' }}</span>
                      <span>·</span>
                    </template>
                    <span>{{ getFrequencyLabel(habit) }}</span>
                    <span>·</span>
                    <span>Start {{ habit.startDate }}</span>
                    <template v-if="habit.endDate">
                      <span>·</span>
                      <span>End {{ habit.endDate }}</span>
                    </template>
                    <template v-if="habit.currentConfig?.trackingMode === 'measured'">
                      <span>·</span>
                      <span>{{ displayMeasurement(habit) }}</span>
                    </template>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <UDropdownMenu :items="[[{ label: 'Edit', icon: 'i-lucide-pencil', click: () => handleEditHabit(habit, idx) }, { label: 'Delete', icon: 'i-lucide-trash-2', click: () => handleDeleteHabit(habit) }]]">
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
