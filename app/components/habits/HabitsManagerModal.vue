<script setup lang="ts">

const emit = defineEmits<{
  'add-habit': []
}>();

const { isOpen, close, open, activeHabits, archivedHabits, addHabit, updateHabit, reorderHabits, removeHabit } = useHabitsManager();
const { isOpen: addHabitOpen, openCreate: openAddHabitModal, openEdit: openEditHabitModal } = useAddHabit();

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
  // Delegate opening to layout; keep manager open (nested modals)
  emit('add-habit');
};


const handleEditHabit = (habit: any, index: number) => {
  if (!habit) return;
  openEditHabitModal(habit, { hasEntries: !!habit.hasEntries });
};

const deletingId = ref<string | null>(null);
const handleDeleteHabit = async (habit: any) => {
  if (deletingId.value) return;
  deletingId.value = habit.id;
  try {
    await removeHabit(habit.id);
  } catch (e: any) {
    console.error('[Habits] delete failed', e);
  } finally {
    deletingId.value = null;
  }
}

const isBooleanHabit = (habit: any) => habit?.currentConfig?.trackingMode === 'boolean' && !!habit?.currentConfig?.boolean;
const isMeasuredHabit = (habit: any) => habit?.currentConfig?.trackingMode === 'measured' && !!habit?.currentConfig?.measured;

const formatBooleanCount = (habit: any) => {
  const cfg = habit.currentConfig?.boolean;
  if (!cfg) return '';
  const count = Number(cfg.count || 0);
  if (!count) return '';
  const label = count === 1 ? 'time' : 'times';
  return `${count} ${label}`;
};

const formatBooleanCadence = (habit: any) => {
  const cfg = habit.currentConfig?.boolean;
  if (!cfg) return '';
  const interval = Number(cfg.interval || 1);
  const unit = String(cfg.unit || 'day');
  const unitLabel = interval === 1 ? unit : `${interval} ${unit}s`;
  return `Every ${unitLabel}`;
};

const formatMeasuredCadence = (habit: any) => {
  const m = habit.currentConfig?.measured;
  if (!m) return '';
  const interval = Number(m.cadenceInterval || 1);
  const unit = String(m.cadenceUnit || 'day');
  const unitLabel = interval === 1 ? unit : `${interval} ${unit}s`;
  return `Every ${unitLabel}`;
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
  const dirText = dir === 'at-least' ? 'At least' : 'At most';

  if (m.category === 'time') {
    if (m.goalValue != null && (m.goalUnit || m.unit)) {
      return `${dirText} ${m.goalValue} ${(m.goalUnit || m.unit)}`;
    }
    if (m.goalParts) {
      const hh = m.goalParts.hh ?? 0;
      const mm = m.goalParts.mm ?? 0;
      const ss = m.goalParts.ss ?? 0;
      const fmt = (m.timeFormat || '').toLowerCase();
      const rendered =
        fmt === 'hh:mm:ss'
          ? `${hh}h ${mm}m ${ss}s`
          : fmt === 'hh:mm'
            ? `${hh}h ${mm}m`
            : fmt === 'mm:ss'
              ? `${mm}m ${ss}s`
              : `${hh}h ${mm}m ${ss}s`;
      return `${dirText} ${rendered}`;
    }
  }

  if (m.goalValue != null && (m.goalUnit || m.unit)) {
    return `${dirText} ${m.goalValue} ${(m.goalUnit || m.unit)}`;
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
<UModal
  v-model:open="modalOpen"
  size="xl"
  :ui="{ overlay: 'z-[60]', content: 'max-w-3xl z-[65]' }"
>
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
                    <template v-if="isBooleanHabit(habit)">
                      <span v-if="habit.currentConfig?.direction">
                        {{ normalizeDirection(habit.currentConfig.direction) === 'at-least' ? 'At least' : 'At most' }}
                      </span>
                      <span v-if="habit.currentConfig?.direction && formatBooleanCount(habit)">·</span>
                      <span v-if="formatBooleanCount(habit)">{{ formatBooleanCount(habit) }}</span>
                      <span v-if="formatBooleanCadence(habit)">·</span>
                      <span v-if="formatBooleanCadence(habit)">{{ formatBooleanCadence(habit) }}</span>
                    </template>
                    <template v-else-if="isMeasuredHabit(habit)">
                      <span>{{ displayMeasurement(habit) }}</span>
                      <span>·</span>
                      <span>{{ formatMeasuredCadence(habit) }}</span>
                      <span>·</span>
                    </template>
                    <span>Start {{ habit.startDate }}</span>
                    <template v-if="habit.endDate">
                      <span>·</span>
                      <span>End {{ habit.endDate }}</span>
                    </template>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <UDropdownMenu
                    :items="[[
                      { label: 'Edit', icon: 'i-lucide-pencil', disabled: deletingId === habit.id, onSelect: () => handleEditHabit(habit, idx) },
                      { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', disabled: deletingId === habit.id, onSelect: () => handleDeleteHabit(habit) }
                    ]]"
                    :content="{ side: 'bottom', align: 'start', sideOffset: 6, class: 'z-[70]' }"
                  >
                    <UButton icon="i-lucide-more-vertical" color="neutral" variant="ghost" size="sm" :loading="deletingId === habit.id" :disabled="deletingId === habit.id" />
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
