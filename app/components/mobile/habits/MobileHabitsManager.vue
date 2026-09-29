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
  <MobileFullscreenModal v-model:open="open" title="Manage habits" :footer-visible="draftOrder.length > 0">
    <template #close>
      <UButton
        color="neutral"
        variant="soft"
        size="xs"
        square
        icon="i-lucide-chevron-left"
        class="mobile-icon-button directional-chevron-button"
        aria-label="Back to habits"
        @click="open = false"
      />
    </template>
    <template #done>
      <span class="size-7" aria-hidden="true" />
    </template>
    <div class="grid gap-5 px-2.5 pb-6 pt-4 [&_section>h3]:mx-[3px] [&_section>h3]:mb-[7px] [&_section>h3]:text-center [&_section>h3]:text-[10px] [&_section>h3]:font-extrabold [&_section>h3]:uppercase [&_section>h3]:tracking-[.09em] [&_section>h3]:text-[var(--mobile-ledger-muted)]">
      <section v-if="draftOrder.length">
        <h3>Active</h3>
        <div ref="activeListEl" class="mobile-group">
          <div
            v-for="(habit, index) in draftOrder"
            :key="habit.id"
            class="mobile-reorder-row relative flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] px-2 py-[7px] first:border-t-0 [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:break-words [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]"
            :data-mobile-reorder-id="habit.id"
            :data-dragging="reorder.activeId.value === habit.id"
          >
            <button type="button" class="inline-flex h-[38px] w-[26px] touch-none items-center justify-center text-[var(--mobile-ledger-faint)]" aria-label="Hold and drag to reorder" @pointerdown="reorder.start($event, habit.id)">
              <UIcon name="i-lucide-grip-vertical" class="size-4" />
            </button>
            <span class="mobile-habits-row-icon" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
            <strong>{{ habit.title }}</strong>
            <div class="flex shrink-0 items-center gap-0.5">
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-arrow-up" :disabled="index === 0" :aria-label="`Move ${habit.title} up`" @click="reorder.move(habit.id, -1)" />
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-arrow-down" :disabled="index === draftOrder.length - 1" :aria-label="`Move ${habit.title} down`" @click="reorder.move(habit.id, 1)" />
              <UDropdownMenu :items="[[
                { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => edit(habit) },
                { label: 'Archive', icon: 'i-lucide-archive', onSelect: () => archiving.request(habit) },
                { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => confirmDelete(habit) }
              ]]">
                <UButton color="neutral" variant="ghost" size="xs" square :icon="appIcons.more" :aria-label="`Actions for ${habit.title}`" />
              </UDropdownMenu>
            </div>
          </div>
        </div>
      </section>

      <MobileEmptyState
        v-else
        icon="i-lucide-list-checks"
        title="No current habits"
        :description="manager.archivedHabits.value.length
          ? 'Create a new habit, or restore one from your archive below.'
          : 'Create your first habit and start tracking it today.'"
      >
        <UButton color="primary" variant="solid" icon="i-lucide-plus" label="Create habit" @click="emit('add')" />
      </MobileEmptyState>

      <section v-if="manager.archivedHabits.value.length">
        <h3>Archived</h3>
        <div class="mobile-group">
          <div v-for="habit in manager.archivedHabits.value" :key="habit.id" class="flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] py-[7px] pl-[42px] pr-2 opacity-70 first:border-t-0 [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:break-words [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]">
            <span class="mobile-habits-row-icon" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
            <strong>{{ habit.title }}</strong>
            <UButton color="primary" variant="ghost" size="xs" label="Restore" :loading="restoringId === habit.id" @click="restore(habit)" />
            <UButton color="error" variant="ghost" size="xs" square icon="i-lucide-trash-2" :aria-label="`Delete ${habit.title}`" @click="confirmDelete(habit)" />
          </div>
        </div>
      </section>

    </div>
    <template #footer>
      <UButton block color="primary" variant="solid" icon="i-lucide-plus" label="Add Habit" class="min-h-11 rounded-full" @click="emit('add')" />
    </template>
  </MobileFullscreenModal>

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
