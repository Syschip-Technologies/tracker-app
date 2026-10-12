const HABITS_MANAGER_OPEN_KEY = 'habits.manager.open';

export function useHabitsManager() {
  const isOpen = useState<boolean>(HABITS_MANAGER_OPEN_KEY, () => false)
  const api = useHabitsApi()

  const open = async () => {
    isOpen.value = true
    await api.refresh({ silent: true })
  }
  const close = () => { isOpen.value = false }
  const toggle = () => { isOpen.value = !isOpen.value }

  const activeHabits = computed(() => (api.items.value || []).filter(h => !h.archivedAt))
  const archivedHabits = computed(() => (api.items.value || []).filter(h => !!h.archivedAt))

  const addHabit = async (habit: any) => {
    return await api.createFromModal(habit)
  }

  const updateHabit = async (habitId: string, modalHabit: any, opts: { applyScope?: 'future'|'history', original?: any } = {}) => {
    return await api.updateHabitFromModal(habitId, modalHabit, opts)
  }

  const reorderHabits = async (fromIndex: number, toIndex: number) => {
    const snapshot = [...api.items.value]
    const active = snapshot.filter(h => !h.archivedAt)
    const archived = snapshot.filter(h => !!h.archivedAt)

    if (fromIndex < 0 || toIndex < 0 || fromIndex >= active.length || toIndex >= active.length) {
      return
    }

    const removed = active.splice(fromIndex, 1)[0]
    if (!removed) return
    active.splice(toIndex, 0, removed)

    const reorderedActive = active.map((habit, index) => ({ ...habit, sortOrder: index }))
    const archivedStart = reorderedActive.length
    const reorderedArchived = archived.map((habit, index) => ({ ...habit, sortOrder: archivedStart + index }))
    try {
      const next = [...reorderedActive, ...reorderedArchived]
      await api.reorderItems(next, snapshot)
    } catch {
      api.items.value = snapshot
      console.error('[Habits] reorder_persist_failed_rollback')
    }
  }

  const removeHabit = async (id: string) => { await api.deleteHabit(id) }
  const archiveHabit = async (id: string) => await api.setArchived(id, new Date().toISOString())
  const restoreHabit = async (id: string) => await api.setArchived(id, null)

  return { isOpen, open, close, toggle, activeHabits, archivedHabits, addHabit, updateHabit, reorderHabits, removeHabit, archiveHabit, restoreHabit }
}
