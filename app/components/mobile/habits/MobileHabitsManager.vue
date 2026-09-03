<script setup lang="ts">
import type { Habit } from '~~/lib/domain/habits'
import { resolveHabitIcon } from '~~/lib/domain/habitIcons'

const emit = defineEmits<{ add: [] }>()
const manager = useHabitsManager()
const habitsApi = useHabitsApi()
const haptics = useNativeHaptics()
const toast = useToast()
const { openEdit: openEditHabit } = useAddHabit()

const draftOrder = ref<Habit[]>([])
const deleteHabit = ref<Habit | null>(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const restoringId = ref<string | null>(null)
const activeListEl = ref<HTMLElement | null>(null)
const draggedHabitId = ref<string | null>(null)
const dragging = ref(false)
const savingOrder = ref(false)
let longPressTimer: ReturnType<typeof setTimeout> | null = null
let dragPointer: { pointerId: number; habitId: string; startX: number; startY: number } | null = null
let dragInitialOrder: Habit[] | null = null
let dragClientY: number | null = null
let autoScrollFrame: number | null = null

const open = computed({ get: () => manager.isOpen.value, set: (value) => value ? manager.open() : manager.close() })

watch(manager.activeHabits, (habits) => {
  if (!dragging.value && !savingOrder.value) draftOrder.value = habits.slice()
}, { immediate: true, deep: true })

function cancelLongPress() {
  if (longPressTimer) clearTimeout(longPressTimer)
  longPressTimer = null
}

function stopPointerTracking() {
  window.removeEventListener('pointermove', handleDragPointerMove)
  window.removeEventListener('pointerup', handleDragPointerUp)
  window.removeEventListener('pointercancel', cancelDragInteraction)
  window.removeEventListener('blur', cancelDragInteraction)
  dragPointer = null
}

function resetDragState() {
  cancelLongPress()
  stopPointerTracking()
  if (autoScrollFrame != null) cancelAnimationFrame(autoScrollFrame)
  autoScrollFrame = null
  dragClientY = null
  dragInitialOrder = null
  dragging.value = false
  draggedHabitId.value = null
}

function cancelDragInteraction(event?: Event) {
  if (event instanceof PointerEvent && dragPointer && event.pointerId !== dragPointer.pointerId) return
  const initialOrder = dragInitialOrder
  resetDragState()
  if (initialOrder) draftOrder.value = initialOrder
}

function startDrag(event: PointerEvent, habitId: string) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  resetDragState()
  dragPointer = {
    pointerId: event.pointerId,
    habitId,
    startX: event.clientX,
    startY: event.clientY
  }
  dragInitialOrder = draftOrder.value.slice()
  window.addEventListener('pointermove', handleDragPointerMove, { passive: false })
  window.addEventListener('pointerup', handleDragPointerUp)
  window.addEventListener('pointercancel', cancelDragInteraction)
  window.addEventListener('blur', cancelDragInteraction)
  longPressTimer = setTimeout(() => {
    if (!dragPointer || dragPointer.pointerId !== event.pointerId) return
    draggedHabitId.value = habitId
    dragging.value = true
    void haptics.impact('light')
  }, 220)
}

function reorderAtPointer(clientY: number) {
  const habitId = draggedHabitId.value
  const moved = draftOrder.value.find(habit => habit.id === habitId)
  if (!habitId || !moved || !activeListEl.value) return

  const rows = Array.from(activeListEl.value.querySelectorAll<HTMLElement>('[data-mobile-habit-id]'))
    .filter(row => row.dataset.mobileHabitId !== habitId)
  const insertionIndex = rows.findIndex((row) => {
    const bounds = row.getBoundingClientRect()
    return clientY < bounds.top + bounds.height / 2
  })
  const next = draftOrder.value.filter(habit => habit.id !== habitId)
  next.splice(insertionIndex === -1 ? next.length : insertionIndex, 0, moved)
  if (next.every((habit, index) => habit.id === draftOrder.value[index]?.id)) return
  draftOrder.value = next
  void haptics.selection()
}

function scrollOwnerForActiveList() {
  let candidate = activeListEl.value?.parentElement ?? null
  while (candidate && candidate !== document.body) {
    const overflowY = getComputedStyle(candidate).overflowY
    if (/(auto|scroll)/.test(overflowY) && candidate.scrollHeight > candidate.clientHeight) return candidate
    candidate = candidate.parentElement
  }
  return null
}

function runDragAutoScroll() {
  autoScrollFrame = null
  if (!dragging.value || dragClientY == null) return
  const scrollOwner = scrollOwnerForActiveList()
  if (!scrollOwner) return

  const bounds = scrollOwner.getBoundingClientRect()
  const edgeSize = Math.min(56, bounds.height * 0.18)
  const topPressure = Math.max(0, bounds.top + edgeSize - dragClientY)
  const bottomPressure = Math.max(0, dragClientY - (bounds.bottom - edgeSize))
  const direction = bottomPressure > 0 ? 1 : topPressure > 0 ? -1 : 0
  if (!direction) return

  const pressure = Math.max(topPressure, bottomPressure) / edgeSize
  const previousScrollTop = scrollOwner.scrollTop
  scrollOwner.scrollTop += direction * Math.max(2, pressure * 10)
  if (scrollOwner.scrollTop === previousScrollTop) return
  reorderAtPointer(dragClientY)
  autoScrollFrame = requestAnimationFrame(runDragAutoScroll)
}

function scheduleDragAutoScroll() {
  if (autoScrollFrame == null) autoScrollFrame = requestAnimationFrame(runDragAutoScroll)
}

function handleDragPointerMove(event: PointerEvent) {
  if (!dragPointer || event.pointerId !== dragPointer.pointerId) return
  if (!dragging.value) {
    const distance = Math.hypot(event.clientX - dragPointer.startX, event.clientY - dragPointer.startY)
    if (distance > 10) resetDragState()
    return
  }
  if (event.cancelable) event.preventDefault()
  dragClientY = event.clientY
  reorderAtPointer(event.clientY)
  scheduleDragAutoScroll()
}

function handleDragPointerUp(event: PointerEvent) {
  if (!dragPointer || event.pointerId !== dragPointer.pointerId) return
  const shouldSave = dragging.value
  resetDragState()
  if (shouldSave) void saveDraggedOrder()
}

async function saveDraggedOrder() {
  savingOrder.value = true
  const snapshot = habitsApi.items.value.slice()
  const next = [...draftOrder.value, ...manager.archivedHabits.value]
  try {
    await habitsApi.reorderItems(next, snapshot)
  } catch {
    draftOrder.value = manager.activeHabits.value.slice()
    toast.add({ title: 'Order not saved', description: 'Your previous order was restored.', color: 'error' })
  } finally {
    savingOrder.value = false
  }
}

onBeforeUnmount(resetDragState)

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
      <section>
        <h3>Active</h3>
        <div ref="activeListEl" class="overflow-hidden rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
          <div
            v-for="(habit, index) in draftOrder"
            :key="habit.id"
            class="relative flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] px-2 py-[7px] transition-[transform,box-shadow,outline-color] duration-150 first:border-t-0 data-[dragging=true]:z-10 data-[dragging=true]:shadow-[0_7px_20px_rgb(15_23_42/.16)] data-[dragging=true]:outline data-[dragging=true]:-outline-offset-1 data-[dragging=true]:outline-[var(--ui-primary)] motion-reduce:transition-none [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:truncate [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]"
            :data-mobile-habit-id="habit.id"
            :data-dragging="dragging && draggedHabitId === habit.id"
          >
            <button type="button" class="inline-flex h-[38px] w-[26px] touch-none items-center justify-center text-[var(--mobile-ledger-faint)]" aria-label="Hold and drag to reorder" @pointerdown="startDrag($event, habit.id)">
              <UIcon name="i-lucide-grip-vertical" class="size-4" />
            </button>
            <span class="mobile-habits-row-icon" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
            <strong>{{ habit.title }}</strong>
            <div class="flex shrink-0 items-center gap-0.5">
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-arrow-up" :disabled="index === 0" :aria-label="`Move ${habit.title} up`" @click="moveBy(index, -1)" />
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-arrow-down" :disabled="index === draftOrder.length - 1" :aria-label="`Move ${habit.title} down`" @click="moveBy(index, 1)" />
              <UButton color="primary" variant="ghost" size="xs" square icon="i-lucide-pencil" :aria-label="`Edit ${habit.title}`" @click="edit(habit)" />
              <UButton color="error" variant="ghost" size="xs" square icon="i-lucide-trash-2" :aria-label="`Delete ${habit.title}`" @click="confirmDelete(habit)" />
            </div>
          </div>
        </div>
      </section>

      <section v-if="manager.archivedHabits.value.length">
        <h3>Archived</h3>
        <div class="overflow-hidden rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
          <div v-for="habit in manager.archivedHabits.value" :key="habit.id" class="flex min-h-12 items-center gap-2 border-t border-[var(--mobile-ledger-divider)] py-[7px] pl-[42px] pr-2 opacity-70 first:border-t-0 [&>strong]:min-w-0 [&>strong]:flex-1 [&>strong]:truncate [&>strong]:text-[12.5px] [&>strong]:text-[var(--mobile-ledger-heading)]">
            <span class="mobile-habits-row-icon" aria-hidden="true"><UIcon :name="resolveHabitIcon(habit.title, habit.description)" class="size-[18px]" /></span>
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

<style scoped src="./mobile-habit-row.css"></style>
