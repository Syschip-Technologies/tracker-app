<script setup lang="ts">
import type { Habit } from '~~/lib/domain/habits'
import { resolveHabitIcon } from '~~/lib/domain/habitIcons'

const emit = defineEmits<{ add: [] }>()
const manager = useHabitsManager()
const habitsApi = useHabitsApi()
const haptics = useNativeHaptics()
const toast = useToast()

const draftOrder = ref<Habit[]>([])
const deleteHabit = ref<Habit | null>(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const restoringId = ref<string | null>(null)
const dragFrom = ref<number | null>(null)
const dragging = ref(false)
let longPressTimer: ReturnType<typeof setTimeout> | null = null

const open = computed({ get: () => manager.isOpen.value, set: (value) => value ? manager.open() : manager.close() })

watch(manager.activeHabits, (habits) => {
  if (!dragging.value) draftOrder.value = habits.slice()
}, { immediate: true, deep: true })

function cancelLongPress() {
  if (longPressTimer) clearTimeout(longPressTimer)
  longPressTimer = null
}

function startDrag(event: PointerEvent, index: number) {
  cancelLongPress()
  const target = event.currentTarget as HTMLElement
  longPressTimer = setTimeout(() => {
    dragFrom.value = index
    dragging.value = true
    target.setPointerCapture?.(event.pointerId)
    void haptics.impact('light')
  }, 220)
}

function moveDrag(event: PointerEvent) {
  if (!dragging.value || dragFrom.value == null) return
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-mobile-habit-index]')
  const nextIndex = Number(target?.dataset.mobileHabitIndex)
  if (!Number.isInteger(nextIndex) || nextIndex === dragFrom.value || nextIndex < 0 || nextIndex >= draftOrder.value.length) return
  const next = draftOrder.value.slice()
  const [moved] = next.splice(dragFrom.value, 1)
  if (!moved) return
  next.splice(nextIndex, 0, moved)
  draftOrder.value = next
  dragFrom.value = nextIndex
  void haptics.selection()
}

async function finishDrag() {
  cancelLongPress()
  if (!dragging.value) return
  dragging.value = false
  dragFrom.value = null
  const snapshot = habitsApi.items.value.slice()
  const next = [...draftOrder.value, ...manager.archivedHabits.value]
  try {
    await habitsApi.reorderItems(next, snapshot)
  } catch {
    draftOrder.value = manager.activeHabits.value.slice()
    toast.add({ title: 'Order not saved', description: 'Your previous order was restored.', color: 'error' })
  }
}

function moveBy(index: number, direction: -1 | 1) {
  const to = index + direction
  if (to < 0 || to >= draftOrder.value.length) return
  const next = draftOrder.value.slice()
  const [moved] = next.splice(index, 1)
  if (!moved) return
  next.splice(to, 0, moved)
  const snapshot = habitsApi.items.value.slice()
  draftOrder.value = next
  void habitsApi.reorderItems([...next, ...manager.archivedHabits.value], snapshot).catch(() => {
    draftOrder.value = manager.activeHabits.value.slice()
    toast.add({ title: 'Order not saved', color: 'error' })
  })
}

function confirmDelete(habit: Habit) {
  deleteHabit.value = habit
  deleteOpen.value = true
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
  restoringId.value = habit.id
  const snapshot = habitsApi.items.value.slice()
  habitsApi.items.value = snapshot.map((item) => item.id === habit.id ? { ...item, archivedAt: null } : item)
  try {
    await $fetch(`/api/habits/${habit.id}`, { method: 'PUT', body: { archivedAt: null } })
    toast.add({ title: 'Habit restored', color: 'success' })
  } catch {
    habitsApi.items.value = snapshot
    toast.add({ title: 'Habit not restored', color: 'error' })
  } finally {
    restoringId.value = null
  }
}
</script>

<template>
  <MobileFullscreenModal v-model:open="open" title="Manage habits">
    <template #header>
      <header class="h-[calc(var(--mobile-page-header-height)+var(--native-safe-area-top))] shrink-0 border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]">
        <div class="grid h-full grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-x-1 px-[var(--mobile-page-x)] pb-[11px] pt-[calc(var(--native-safe-area-top)+11px)]">
          <UButton
            color="neutral"
            variant="soft"
            size="xs"
            square
            icon="i-lucide-chevron-left"
            class="mobile-icon-button mobile-icon-button--header directional-chevron-button justify-self-start"
            aria-label="Back to habits"
            @click="open = false"
          />
          <div class="min-w-0 text-center">
            <h2 class="truncate font-display text-[15px] font-extrabold leading-tight text-[var(--mobile-ledger-header-text)]">Manage habits</h2>
          </div>
          <span class="size-7 justify-self-end" aria-hidden="true" />
        </div>
      </header>
    </template>
    <div class="grid gap-5 px-2.5 pb-6 pt-4 [&_section>h3]:mx-[3px] [&_section>h3]:mb-[7px] [&_section>h3]:text-center [&_section>h3]:text-[10px] [&_section>h3]:font-extrabold [&_section>h3]:uppercase [&_section>h3]:tracking-[.09em] [&_section>h3]:text-[var(--mobile-ledger-muted)]">
      <section>
        <h3>Active</h3>
        <div class="overflow-hidden rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
          <div
            v-for="(habit, index) in draftOrder"
            :key="habit.id"
            class="flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] px-2 py-[7px] transition-[transform,background] duration-150 first:border-t-0 data-[dragging=true]:bg-[color-mix(in_srgb,var(--ui-primary)_10%,var(--mobile-ledger-card))] data-[dragging=true]:shadow-[0_7px_20px_rgb(15_23_42/.16)] motion-reduce:transition-none [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:truncate [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]"
            :data-mobile-habit-index="index"
            :data-dragging="dragging && dragFrom === index"
          >
            <button type="button" class="inline-flex h-[38px] w-[26px] touch-none items-center justify-center text-[var(--mobile-ledger-faint)]" aria-label="Hold and drag to reorder" @pointerdown="startDrag($event, index)" @pointermove.prevent="moveDrag" @pointerup="finishDrag" @pointercancel="finishDrag" @pointerleave="cancelLongPress">
              <UIcon name="i-lucide-grip-vertical" class="size-4" />
            </button>
            <span class="inline-flex size-[27px] shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_srgb,var(--ui-primary)_20%,var(--mobile-ledger-border))] bg-[color-mix(in_srgb,var(--ui-primary)_7%,var(--mobile-ledger-card))] text-[color-mix(in_srgb,var(--ui-primary)_68%,var(--mobile-ledger-text))]"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-3.5" /></span>
            <strong>{{ habit.title }}</strong>
            <UDropdownMenu :items="[[
              { label: 'Move up', icon: 'i-lucide-arrow-up', disabled: index === 0, onSelect: () => moveBy(index, -1) },
              { label: 'Move down', icon: 'i-lucide-arrow-down', disabled: index === draftOrder.length - 1, onSelect: () => moveBy(index, 1) },
              { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => confirmDelete(habit) }
            ]]">
              <UButton color="neutral" variant="soft" size="sm" square icon="i-lucide-ellipsis-vertical" class="mobile-icon-button mobile-icon-button--compact" :aria-label="`Actions for ${habit.title}`" />
            </UDropdownMenu>
          </div>
        </div>
      </section>

      <section v-if="manager.archivedHabits.value.length">
        <h3>Archived</h3>
        <div class="overflow-hidden rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
          <div v-for="habit in manager.archivedHabits.value" :key="habit.id" class="flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] py-[7px] pl-[42px] pr-2 opacity-70 first:border-t-0 [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:truncate [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]">
            <span class="inline-flex size-[27px] shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_srgb,var(--ui-primary)_20%,var(--mobile-ledger-border))] bg-[color-mix(in_srgb,var(--ui-primary)_7%,var(--mobile-ledger-card))] text-[color-mix(in_srgb,var(--ui-primary)_68%,var(--mobile-ledger-text))]"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-3.5" /></span>
            <strong>{{ habit.title }}</strong>
            <UButton color="primary" variant="ghost" size="xs" label="Restore" :loading="restoringId === habit.id" @click="restore(habit)" />
          </div>
        </div>
      </section>

    </div>
    <template #footer>
      <UButton block color="primary" variant="solid" icon="i-lucide-plus" label="Add Habit" class="min-h-11 rounded-full" @click="emit('add')" />
    </template>
  </MobileFullscreenModal>

  <UModal v-model:open="deleteOpen" title="Delete habit?" :description="deleteHabit ? `Delete ${deleteHabit.title} and all of its logged history? This cannot be undone.` : 'This cannot be undone.'" :ui="{ content: 'max-w-[20rem] rounded-xl' }">
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Cancel" :disabled="deleting" @click="deleteOpen = false" />
        <UButton color="error" variant="solid" label="Delete habit" :loading="deleting" @click="remove" />
      </div>
    </template>
  </UModal>
</template>
