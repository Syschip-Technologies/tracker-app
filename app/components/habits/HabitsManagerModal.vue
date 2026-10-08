<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'

import { formatTimePartsSmart, formatTimeValueShort } from '~~/lib/domain/timeDisplay';

const emit = defineEmits<{
  'add-habit': []
}>();

const { isOpen, close, open, activeHabits, archivedHabits, reorderHabits, removeHabit, restoreHabit } = useHabitsManager();
const { openEdit: openEditHabitModal } = useAddHabit();
const toast = useToast();
const billingPaywall = useBillingPaywall();
const billing = useBilling();
const archiving = useHabitArchiving();
const restoringId = ref<string | null>(null);

const handleRestoreHabit = async (habit: any) => {
  if (!habit?.id || restoringId.value) return;
  if (!await billingPaywall.admit({ resource: 'active_habits', action: 'restore_habit' })) return;
  restoringId.value = habit.id;
  try {
    await restoreHabit(habit.id);
    toast.add({ title: 'Habit restored', color: 'success' });
    void billing.fetchStatus(true).catch(() => undefined);
  } catch (error) {
    const problem = billingPaywall.handleMutationError(error, {
      action: 'restore_habit', onUnlocked: () => handleRestoreHabit(habit)
    });
    if (problem?.code !== 'quota_exceeded') toast.add({
      title: 'Habit not restored',
      description: problem?.message ?? 'Try again when your connection is stable.',
      color: 'error'
    });
  } finally {
    restoringId.value = null;
  }
};

const draggedIndex = ref<number | null>(null);
const dropIndex = ref<number | null>(null);
const activeScrollRef = ref<HTMLElement | null>(null);
const dragClientY = ref<number | null>(null);

const AUTO_SCROLL_ZONE_PX = 56;
const AUTO_SCROLL_MAX_STEP_PX = 18;
let autoScrollRaf: number | null = null;

const updateDragClientY = (event: DragEvent) => {
  if (typeof event.clientY === 'number') {
    dragClientY.value = event.clientY;
  }
};

const startAutoScroll = () => {
  if (!import.meta.client) return;
  if (autoScrollRaf != null) return;

  const tick = () => {
    if (draggedIndex.value == null) {
      autoScrollRaf = null;
      dragClientY.value = null;
      return;
    }

    const el = activeScrollRef.value;
    const y = dragClientY.value;
    if (el && typeof y === 'number') {
      const rect = el.getBoundingClientRect();
      const topZoneEnd = rect.top + AUTO_SCROLL_ZONE_PX;
      const bottomZoneStart = rect.bottom - AUTO_SCROLL_ZONE_PX;

      let delta = 0;
      if (y < topZoneEnd) {
        const t = Math.min(1, Math.max(0, (topZoneEnd - y) / AUTO_SCROLL_ZONE_PX));
        delta = -Math.round(t * AUTO_SCROLL_MAX_STEP_PX);
      } else if (y > bottomZoneStart) {
        const t = Math.min(1, Math.max(0, (y - bottomZoneStart) / AUTO_SCROLL_ZONE_PX));
        delta = Math.round(t * AUTO_SCROLL_MAX_STEP_PX);
      }

      if (delta !== 0) {
        el.scrollTop += delta;
      }
    }

    autoScrollRaf = window.requestAnimationFrame(tick);
  };

  autoScrollRaf = window.requestAnimationFrame(tick);
};

const stopAutoScroll = () => {
  if (!import.meta.client) return;
  if (autoScrollRaf != null) {
    window.cancelAnimationFrame(autoScrollRaf);
    autoScrollRaf = null;
  }
  dragClientY.value = null;
};

const handleDragStart = (index: number) => {
  draggedIndex.value = index;
  startAutoScroll();
};

const handleDragOver = (event: DragEvent, index: number) => {
  event.preventDefault();
  updateDragClientY(event);
  if (draggedIndex.value == null) return;
  const el = event.currentTarget as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const midpoint = rect.top + rect.height / 2;
  const isAfter = (event.clientY ?? midpoint) > midpoint;
  dropIndex.value = isAfter ? index + 1 : index;
};

const handleDragEnd = () => {
  draggedIndex.value = null;
  dropIndex.value = null;
  stopAutoScroll();
};

const handleDrop = (index: number) => {
  if (draggedIndex.value !== null) {
    const insertAt = dropIndex.value ?? index;
    let toIndex = insertAt;
    if (insertAt > draggedIndex.value) toIndex = insertAt - 1;
    if (toIndex !== draggedIndex.value) reorderHabits(draggedIndex.value, toIndex);
  }
  draggedIndex.value = null;
  dropIndex.value = null;
  stopAutoScroll();
};

const handleActiveScrollDragOver = (event: DragEvent) => {
  event.preventDefault();
  updateDragClientY(event);
};

const showDropPlaceholder = computed(() => {
  if (draggedIndex.value == null) return false;
  if (dropIndex.value == null) return false;
  // Inserting at the same spot (or immediately after) results in no movement.
  return dropIndex.value !== draggedIndex.value && dropIndex.value !== draggedIndex.value + 1;
});

const dropPlaceholderIndex = computed(() => (showDropPlaceholder.value ? dropIndex.value : null));
const activeHabitListKey = computed(() =>
  activeHabits.value.map((habit) => String(habit?.id || '')).join(':')
);
const activeHabitRows = computed(() => {
  const rows: Array<
    | { kind: 'placeholder'; key: string; index: number }
    | { kind: 'habit'; key: string; index: number; habit: any }
  > = [];

  activeHabits.value.forEach((habit, index) => {
    if (dropPlaceholderIndex.value === index) {
      rows.push({ kind: 'placeholder', key: `drop-${index}`, index });
    }

    rows.push({
      kind: 'habit',
      key: habit.id ?? `habit-${index}`,
      index,
      habit
    });
  });

  if (dropPlaceholderIndex.value === activeHabits.value.length) {
    rows.push({
      kind: 'placeholder',
      key: 'drop-end',
      index: activeHabits.value.length
    });
  }

  return rows;
});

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


const handleEditHabit = (habit: any) => {
  if (!habit) return;
  openEditHabitModal(habit);
};

const deletingId = ref<string | null>(null);

const deleteConfirmOpen = ref(false);
const deleteConfirmHabit = ref<any | null>(null);

const confirmDeleting = computed(() => {
  const id = deleteConfirmHabit.value?.id as string | undefined;
  return !!id && deletingId.value === id;
});

const handleDeleteHabit = (habit: any) => {
  if (!habit) return;
  deleteConfirmHabit.value = habit;
  deleteConfirmOpen.value = true;
};

const confirmDeleteHabit = async (habit: any) => {
  if (!habit || deletingId.value) return;
  deletingId.value = habit.id;
  try {
    await removeHabit(habit.id);
    deleteConfirmOpen.value = false;
    deleteConfirmHabit.value = null;
  } catch {
    console.error('[Habits] delete_failed');
  } finally {
    deletingId.value = null;
  }
};

const isBooleanHabit = (habit: any) =>
  habit?.currentConfig?.trackingMode === 'boolean' && !!habit?.currentConfig?.boolean;
const isMeasuredHabit = (habit: any) =>
  habit?.currentConfig?.trackingMode === 'measured' && !!habit?.currentConfig?.measured;

const formatBooleanPrimary = (habit: any) => {
  const cfg = habit.currentConfig?.boolean;
  if (!cfg) return '';
  const count = Number(cfg.count || 0);
  if (!count) return '';
  const dir = normalizeDirection(habit.currentConfig?.direction) || 'at-least';
  const dirText = dir === 'at-least' ? 'At least' : 'At most';
  const label = count === 1 ? 'time' : 'times';
  return `${dirText} ${count} ${label}`;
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
      return `${dirText} ${formatTimeValueShort(m.goalValue, (m.goalUnit || m.unit))}`;
    }
    if (m.goalParts) {
      return `${dirText} ${formatTimePartsSmart(m.goalParts, m.timeFormat)}`;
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
  <DeleteHabitConfirmModal
    v-model:open="deleteConfirmOpen"
    :habit="deleteConfirmHabit"
    :loading="confirmDeleting"
    @confirm="confirmDeleteHabit"
  />
  <ArchiveHabitConfirmModal
    :open="archiving.open.value" :habit="archiving.candidate.value"
    :loading="archiving.pending.value" :error="archiving.error.value"
    @close="archiving.dismiss" @confirm="archiving.confirm"
  />

<UModal
  v-model:open="modalOpen"
  size="xl"
  title="Habit Manager"
  description="Review, reorder, archive, and manage your habit list."
  :ui="{
    overlay: 'z-[60]',
    content: 'max-w-3xl max-h-[calc(100vh-6rem)] max-h-[calc(100dvh-6rem)] overflow-hidden flex flex-col min-h-0 z-[65] border-0 ring-0 shadow-none'
  }"
>
	    <template #content>
	      <UCard
	        :ui="{
	          root: 'flex flex-col flex-1 min-h-0 overflow-hidden border-0 ring-0 shadow-none',
	          header: 'shrink-0',
	          body: 'flex flex-col flex-1 min-h-0 overflow-hidden'
	        }"
	      >
		        <template #header>
		          <div class="flex items-center justify-between gap-3">
		            <h2 class="text-lg font-semibold tracking-tight text-default">Habit Manager</h2>
		            <div class="flex items-center gap-2">
		              <AppButton icon="i-lucide-plus" class="shrink-0" @click="handleAddHabit">
		                Add Habit
		              </AppButton>
		              <UButton
		                color="error"
		                variant="ghost"
                    size="sm"
		                icon="i-lucide-x"
		                aria-label="Close"
		                class="web-close-x shrink-0"
		                @click="modalOpen = false"
		              />
		            </div>
		          </div>
		        </template>

	        <div class="flex flex-col gap-6 flex-1 min-h-0 overflow-hidden">
	          <section class="flex flex-col gap-4" :class="activeHabits.length ? 'flex-1 min-h-0' : ''">
	            <header class="flex items-center justify-between">
	              <h3 class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Active Habits</h3>
	            </header>
	            <div v-if="activeHabits.length === 0" class="rounded-lg border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
	              No Active Habits created
	            </div>
	            <div
	              v-else
	              ref="activeScrollRef"
	              class="flex-1 min-h-0 overflow-y-auto"
	              @dragover="handleActiveScrollDragOver"
	              @drop="handleDrop(activeHabits.length)"
	            >
	              <ul :key="activeHabitListKey" class="rounded-lg border border-default/60 bg-default/40 divide-y divide-default/60">
	                <li
	                  v-for="row in activeHabitRows"
	                  :key="row.key"
	                  :class="row.kind === 'placeholder' ? 'px-4 py-3.5' : 'px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-default/20 transition-colors'"
	                  :aria-hidden="row.kind === 'placeholder' ? 'true' : undefined"
	                  :draggable="row.kind === 'habit'"
	                  @dragstart="row.kind === 'habit' ? handleDragStart(row.index) : undefined"
	                  @dragend="row.kind === 'habit' ? handleDragEnd() : undefined"
	                  @dragover="handleDragOver($event, row.index)"
	                  @drop.stop="handleDrop(row.index)"
	                >
	                  <div
	                    v-if="row.kind === 'placeholder'"
	                    class="h-8 rounded-md border-2 border-dashed border-default/60 bg-default/10"
	                  />
	                  <template v-else>
	                    <div class="flex items-center gap-3 min-w-0 flex-1">
	                      <UIcon name="i-lucide-grip-vertical" class="text-muted cursor-grab hover:text-default shrink-0 transition-colors" />
	                      <div class="text-default font-medium break-words min-w-0 flex-1">{{ row.habit.title }}</div>
	                      <div class="flex items-center gap-2 text-xs text-muted shrink-0">
	                        <template v-if="isBooleanHabit(row.habit)">
	                          <span v-if="formatBooleanPrimary(row.habit)">{{ formatBooleanPrimary(row.habit) }}</span>
	                          <span v-if="formatBooleanCadence(row.habit)">·</span>
	                          <span v-if="formatBooleanCadence(row.habit)">{{ formatBooleanCadence(row.habit) }}</span>
	                        </template>
	                        <template v-else-if="isMeasuredHabit(row.habit)">
	                          <span>{{ displayMeasurement(row.habit) }}</span>
	                          <span>·</span>
	                          <span>{{ formatMeasuredCadence(row.habit) }}</span>
	                          <span>·</span>
	                        </template>
	                        <span>Start {{ row.habit.startDate }}</span>
	                        <template v-if="row.habit.endDate">
	                          <span>·</span>
	                          <span>End {{ row.habit.endDate }}</span>
	                        </template>
	                      </div>
	                    </div>
	                    <div class="flex items-center gap-2 shrink-0">
		                      <UDropdownMenu
		                        :items="[[
		                          { label: 'Edit', icon: 'i-lucide-pencil', disabled: deletingId === row.habit.id, onSelect: () => handleEditHabit(row.habit) },
		                          { label: 'Archive', icon: 'i-lucide-archive', disabled: deletingId === row.habit.id || archiving.pending.value, onSelect: () => archiving.request(row.habit) },
		                          { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', disabled: deletingId === row.habit.id, onSelect: () => handleDeleteHabit(row.habit) }
		                        ]]"
		                        :content="{ side: 'bottom', align: 'start', sideOffset: 6 }"
		                      >
		                        <UButton aria-label="Habit actions" :icon="appIcons.more" color="neutral" variant="ghost" size="sm" :loading="deletingId === row.habit.id" :disabled="deletingId === row.habit.id" />
		                      </UDropdownMenu>
	                    </div>
	                  </template>
	                </li>
	              </ul>
	            </div>
	          </section>

          <section class="space-y-2">
            <UCollapsible class="flex flex-col gap-2">
              <template #default="{ open: archivedOpen }">
                <UButton
                  color="neutral"
                  variant="ghost"
                  class="justify-start px-0 hover:bg-transparent"
                  :trailing-icon="archivedOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                >
                  <h3 class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Archived Habits</h3>
                </UButton>
              </template>

              <template #content>
                <div v-if="archivedHabits.length === 0" class="rounded-lg border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
                  No Archived Habits
                </div>
                <div v-else class="max-h-72 overflow-y-auto">
                  <ul class="rounded-lg border border-default/60 bg-default/40 divide-y divide-default/60">
                    <li v-for="habit in archivedHabits" :key="habit.id" class="px-4 py-3 flex items-center justify-between gap-2">
                      <div class="min-w-0 break-words text-default">{{ habit.title }}</div>
                      <div class="ml-auto flex shrink-0 items-center gap-1">
                        <UButton color="primary" variant="outline" size="xs" label="Restore" :loading="restoringId === habit.id" :disabled="!!restoringId" @click="handleRestoreHabit(habit)" />
                        <UButton color="error" variant="ghost" size="xs" square icon="i-lucide-trash-2" :aria-label="`Delete ${habit.title}`" :disabled="!!restoringId" @click="handleDeleteHabit(habit)" />
                      </div>
                    </li>
                  </ul>
                </div>
              </template>
            </UCollapsible>
          </section>
	        </div>
	      </UCard>
	    </template>
	  </UModal>

  <!-- Add Habit Modal rendered at layout level -->
</template>
