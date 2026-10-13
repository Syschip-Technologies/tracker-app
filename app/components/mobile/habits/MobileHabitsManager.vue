<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { Habit } from '~~/lib/domain/habits'
import { resolveHabitIcon } from '~~/lib/domain/habitIcons'

const emit = defineEmits<{ add: [] }>()
const manager = useHabitsManager()
const habitsApi = useHabitsApi()
const toast = useToast()
const billingPaywall = useBillingPaywall()
const billing = useBilling()
const archiving = useHabitArchiving()
const { openEdit: openEditHabit } = useAddHabit()

const draftOrder = ref<Habit[]>([])
const deleteHabit = ref<Habit | null>(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const restoringId = ref<string | null>(null)
const activeListEl = ref<HTMLElement | null>(null)

const open = computed({ get: () => manager.isOpen.value, set: (value) => value ? manager.open() : manager.close() })

const reorder = useMobileListReorder<Habit>({
  items: () => draftOrder.value,
  setItems: items => { draftOrder.value = items },
  itemKey: habit => habit.id,
  listElement: activeListEl,
  onCommit: async (items) => {
    const snapshot = habitsApi.items.value.slice()
    await habitsApi.reorderItems([...items, ...manager.archivedHabits.value], snapshot)
  },
  onCommitError: () => {
    draftOrder.value = manager.activeHabits.value.slice()
    toast.add({ title: 'Order not saved', description: 'Your previous order was restored.', color: 'error' })
  }
})

watch(manager.activeHabits, (habits) => {
  if (!reorder.dragging.value && !reorder.committing.value) draftOrder.value = habits.slice()
}, { immediate: true, deep: true })

function confirmDelete(habit: Habit) {
  deleteHabit.value = habit
  deleteOpen.value = true
}

function edit(habit: Habit) {
  openEditHabit(habit, { hasEntries: Boolean(habit.hasEntries) })
}

async function remove() {
  if (!deleteHabit.value || deleting.value) return
  deleting.value = true
  try {
    await manager.removeHabit(deleteHabit.value.id)
    deleteOpen.value = false
    deleteHabit.value = null
    toast.add({ title: 'Habit deleted', color: 'success' })
  } catch {
    toast.add({ title: 'Habit not deleted', description: 'Try again when your connection is stable.', color: 'error' })
  } finally {
    deleting.value = false
  }
}

async function restore(habit: Habit) {
  if (!await billingPaywall.admit({ resource: 'active_habits', action: 'restore_habit' })) return
  restoringId.value = habit.id
  try {
    await manager.restoreHabit(habit.id)
    toast.add({ title: 'Habit restored', color: 'success' })
    void billing.fetchStatus(true).catch(() => undefined)
  } catch (error) {
    const problem = billingPaywall.handleMutationError(error, {
      action: 'restore_habit', onUnlocked: () => restore(habit)
    })
    if (problem?.code !== 'quota_exceeded') toast.add({
      title: 'Habit not restored',
      description: problem?.message ?? 'Try again when your connection is stable.',
      color: 'error'
    })
  } finally {
    restoringId.value = null
  }
}
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" title="Manage habits" :footer-visible="draftOrder.length > 0">
    <template #leading>
      <UButton
        color="neutral"
        variant="soft"
        square
        icon="i-lucide-chevron-left"
        class="mobile-icon-button directional-chevron-button"
        aria-label="Back to habits"
        @click="open = false"
      />
    </template>
    <div class="grid gap-5 px-[var(--mobile-page-x)] pb-6 pt-4">
      <section v-if="draftOrder.length">
        <h3 class="mobile-section-label text-center">Active</h3>
        <div ref="activeListEl" class="mobile-group">
          <div
            v-for="(habit, index) in draftOrder"
            :key="habit.id"
            class="mobile-reorder-row flex min-h-[62px] items-center gap-2 border-b border-[var(--mobile-ledger-divider)] px-2.5 py-2 last:border-b-0"
            :data-mobile-reorder-id="habit.id"
            :data-dragging="reorder.activeId.value === habit.id"
          >
            <button type="button" data-reorder-handle class="inline-flex min-h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-[color:var(--mobile-ledger-muted)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]" :aria-label="`Drag ${habit.title} to reorder`" @pointerdown="reorder.start($event, habit.id)">
              <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
            </button>
            <span class="mobile-habits-row-icon" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
            <strong class="mobile-row-title min-w-0 flex-1 break-words">{{ habit.title }}</strong>
            <div class="flex shrink-0 items-center gap-2">
              <UButton color="neutral" variant="soft" square icon="i-lucide-arrow-up" class="mobile-icon-button" :disabled="index === 0" :aria-label="`Move ${habit.title} up`" @click="reorder.move(habit.id, -1)" />
              <UButton color="neutral" variant="soft" square icon="i-lucide-arrow-down" class="mobile-icon-button" :disabled="index === draftOrder.length - 1" :aria-label="`Move ${habit.title} down`" @click="reorder.move(habit.id, 1)" />
              <UDropdownMenu :items="[[
                { label: 'Edit', icon: 'i-lucide-square-pen', onSelect: () => edit(habit) },
                { label: 'Archive', icon: 'i-lucide-archive', onSelect: () => archiving.request(habit) },
                { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => confirmDelete(habit) }
              ]]">
                <UButton color="neutral" variant="soft" square :icon="appIcons.more" class="mobile-icon-button" :aria-label="`Actions for ${habit.title}`" />
              </UDropdownMenu>
            </div>
          </div>
        </div>
      </section>

      <MobileEmptyState
        v-else
        :show-icon="false"
        title="No current habits"
        :description="manager.archivedHabits.value.length
          ? 'Create a new habit, or restore one from your archive below.'
          : 'Create your first habit and start tracking it today.'"
      >
        <UButton color="primary" variant="solid" icon="i-lucide-plus" label="Create habit" class="min-h-11 rounded-full font-bold" @click="emit('add')" />
      </MobileEmptyState>

      <section v-if="manager.archivedHabits.value.length">
        <h3 class="mobile-section-label text-center">Archived</h3>
        <div class="mobile-group">
          <div v-for="habit in manager.archivedHabits.value" :key="habit.id" class="flex min-h-[62px] items-center gap-2 border-b border-[var(--mobile-ledger-divider)] py-2 pl-[46px] pr-2.5 last:border-b-0">
            <span class="mobile-habits-row-icon opacity-70" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
            <strong class="mobile-row-title min-w-0 flex-1 break-words opacity-70">{{ habit.title }}</strong>
            <UButton color="primary" variant="ghost" label="Restore" class="min-h-11 font-bold" :loading="restoringId === habit.id" @click="restore(habit)" />
            <UButton color="error" variant="soft" square icon="i-lucide-trash-2" class="mobile-icon-button mobile-icon-button--danger" :aria-label="`Delete ${habit.title}`" @click="confirmDelete(habit)" />
          </div>
        </div>
      </section>

    </div>
    <template #footer>
      <UButton block color="primary" variant="solid" icon="i-lucide-plus" label="Add habit" class="min-h-11 rounded-full font-bold" @click="emit('add')" />
    </template>
  </MobileFullscreenSurface>

  <ArchiveHabitConfirmModal
    :open="archiving.open.value" :habit="archiving.candidate.value"
    :loading="archiving.pending.value" :error="archiving.error.value"
    @close="archiving.dismiss" @confirm="archiving.confirm"
  />
  <MobileConfirmDialog
    v-model:open="deleteOpen" title="Delete habit?"
    :description="deleteHabit ? `Delete ${deleteHabit.title} and all of its logged history? This cannot be undone.` : 'This cannot be undone.'"
    confirm-label="Delete habit" :loading="deleting" @confirm="remove"
  />
</template>

<style scoped src="./mobile-habit-row.css"></style>
