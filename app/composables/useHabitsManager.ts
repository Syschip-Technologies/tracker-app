const HABITS_MANAGER_OPEN_KEY = 'habits.manager.open';

export function useHabitsManager() {
  const isOpen = useState<boolean>(HABITS_MANAGER_OPEN_KEY, () => false)
  const api = useHabitsApi()

  const open = async () => {
    isOpen.value = true
    if (api.items.value.length === 0) await api.refresh()
  }
  const close = () => { isOpen.value = false }
  const toggle = () => { isOpen.value = !isOpen.value }

  const activeHabits = computed(() => (api.items.value || []).filter(h => !h.archivedAt))
  const archivedHabits = computed(() => (api.items.value || []).filter(h => !!h.archivedAt))

  const addHabit = async (habit: any) => {
    await api.createFromModal(habit)
  }

  const updateHabit = async (habitId: string, modalHabit: any, opts: { applyScope?: 'future'|'history', original?: any } = {}) => {
    await api.updateHabitFromModal(habitId, modalHabit, opts)
  }

  const reorderHabits = (fromIndex: number, toIndex: number) => {
    // client-only visual reorder, no persistence for now
    const arr = [...api.items.value]
    const [removed] = arr.splice(fromIndex, 1)
    arr.splice(toIndex, 0, removed)
    api.items.value = arr
  }

  const removeHabit = async (id: string) => { await api.deleteHabit(id) }

  return { isOpen, open, close, toggle, activeHabits, archivedHabits, addHabit, updateHabit, reorderHabits, removeHabit }
}
