import type { HabitCreateInput, HabitConfigInput, HabitV2 } from '~/lib/domain/habits'

type MeasurementInput = {
  category?: string
  format?: string
  timeFormat?: string
  unit?: string
  goal?: {
    value?: number
    unit?: string
    direction?: 'at-least' | 'at-most'
    parts?: Record<string, number>
  }
  cadence?: { interval?: number, unit?: 'day'|'week'|'month' }
  parts?: Record<string, number>
  count?: {
    amount?: number
    everyCount?: number
    labels?: { singular?: string; plural?: string }
  }
}

export type ModalHabit = {
  title: string
  startDate: string
  endDate?: string | null
  missedEntryMode: 'neutral' | 'not-done'
  frequency?: { count: number, interval: number, unit: 'day'|'week'|'month' }
  tracking: {
    mode: 'boolean' | 'measured'
    direction?: 'at-least'|'at-most'
    measurement?: MeasurementInput
  }
}

export function useHabitsApi() {
  const items = useState<HabitV2[]>('habits.api.items', () => [])
  const loading = useState<boolean>('habits.api.loading', () => false)
  const error = useState<string | null>('habits.api.error', () => null)
  const { isDemoMode } = useDemoMode()
  const demoHabitsBase = useState<HabitV2[] | null>('demo:habits-base', () => null)
  const demoHabitsOverlay = useState<{ added: HabitV2[]; removed: string[] }>('demo:habits-overlay', () => ({ added: [], removed: [] }))

  const rebuildDemoHabits = () => {
    const base = demoHabitsBase.value ?? []
    const removedSet = new Set(demoHabitsOverlay.value.removed)
    const added = demoHabitsOverlay.value.added.filter(habit => !removedSet.has(habit.id))
    const baseFiltered = base.filter(habit => !removedSet.has(habit.id))
    items.value = [...baseFiltered, ...added]
  }

  const refresh = async () => {
    loading.value = true
    error.value = null
    try {
      const res = await $fetch<HabitV2[]>('/api/habits')
      if (isDemoMode.value) {
        demoHabitsBase.value = res
        rebuildDemoHabits()
      } else {
        items.value = res
      }
    } catch (e: unknown) {
      const dataMessage = (e as { data?: string })?.data
      const message = e instanceof Error ? e.message : undefined
      error.value = dataMessage ?? message ?? 'Failed to load habits'
    } finally {
      loading.value = false
    }
  }

  const mapModalToCreate = (habit: ModalHabit): HabitCreateInput => {
    const mode = habit.tracking.mode
    const base: HabitCreateInput = {
      title: habit.title,
      startDate: habit.startDate,
      endDate: habit.endDate ?? null,
      missedEntryMode: habit.missedEntryMode,
      config: {
        trackingMode: mode,
        direction: 'at-least',
        applyScope: 'future',
      } as HabitConfigInput
    }

    if (mode === 'boolean') {
      const dir = (habit.tracking.direction ?? 'at-least') as 'at-least'|'at-most'
      const freq = habit.frequency ?? { count: 1, interval: 1, unit: 'day' as const }
      base.config.direction = dir
      base.config.boolean = {
        count: Number(freq.count) || 1,
        interval: Number(freq.interval) || 1,
        unit: freq.unit
      }
      base.config.effectiveFrom = habit.startDate
    } else {
      // measured
      const m: MeasurementInput = habit.tracking.measurement || {}
      const cat = m.category as string
      const cadence = m.cadence || { interval: 1, unit: 'day' }
      const direction = (m.goal?.direction ?? habit.tracking.direction ?? 'at-least') as 'at-least'|'at-most'
      base.config.direction = direction
      const out: {
        category: string
        unit?: string
        cadenceInterval: number
        cadenceUnit: 'day'|'week'|'month'
        timeFormat?: string
        goalValue?: number
        goalUnit?: string
        goalParts?: Record<string, number>
        everyCount?: number
        countLabelSingular?: string
        countLabelPlural?: string
        customCountLabel?: boolean
      } = {
        category: cat,
        unit: m.unit || m.goal?.unit,
        cadenceInterval: cadence.interval,
        cadenceUnit: cadence.unit
      }
      if (cat === 'time') {
        // time could be value or parts
        if (m.format === 'minutes' || m.format === 'hours' || m.timeFormat === 'minutes' || m.timeFormat === 'hours') {
          out.timeFormat = (m.timeFormat || m.format)
          out.goalValue = Number(m.goal?.value ?? m.goalValue ?? 0)
          out.goalUnit = (m.goal?.unit || out.unit)
        } else {
          // parts based
          out.timeFormat = (m.timeFormat || m.format)
          if (m.parts) out.goalParts = m.parts
          else if (m.goal?.parts) out.goalParts = m.goal.parts
        }
      } else if (cat === 'count') {
        // count flow
        out.everyCount = m.count?.amount ?? m.count?.everyCount
        out.countLabelSingular = m.count?.labels?.singular
        out.countLabelPlural = m.count?.labels?.plural
        out.customCountLabel = Boolean(m.count?.labels && (m.count.labels.singular || m.count.labels.plural))
      } else {
        // numeric measured
        if (m.goal?.value != null) out.goalValue = Number(m.goal.value)
        if (m.goal?.unit) out.goalUnit = m.goal.unit
      }
      base.config.measured = out
      base.config.effectiveFrom = habit.startDate
    }
    return base
  }

  const buildHabitFromCreate = (payload: HabitCreateInput): HabitV2 => {
    const now = new Date().toISOString()
    const habitId = payload.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `demo-habit-${Date.now()}`)
    const effectiveFrom = payload.config.effectiveFrom ?? payload.startDate ?? now.slice(0, 10)
    return {
      id: habitId,
      title: payload.title,
      description: payload.description ?? null,
      startDate: payload.startDate ?? now.slice(0, 10),
      endDate: payload.endDate ?? null,
      missedEntryMode: payload.missedEntryMode ?? 'neutral',
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      currentConfig: {
        id: `${habitId}-config`,
        habitId,
        effectiveFrom,
        trackingMode: payload.config.trackingMode,
        direction: payload.config.direction,
        boolean: payload.config.boolean ?? null,
        measured: payload.config.measured ?? null,
        createdAt: now,
        updatedAt: now
      }
    }
  }

  const createFromModal = async (modalHabit: ModalHabit) => {
    const payload = mapModalToCreate(modalHabit)
    if (isDemoMode.value) {
      const habit = buildHabitFromCreate(payload)
      demoHabitsOverlay.value = {
        added: [...demoHabitsOverlay.value.added.filter(h => h.id !== habit.id), habit],
        removed: demoHabitsOverlay.value.removed.filter(id => id !== habit.id)
      }
      rebuildDemoHabits()
      return habit
    }
    const created = await $fetch<HabitV2>('/api/habits', { method: 'POST', body: payload })
    // ensure server‐truth list to avoid shape drift
    await refresh()
    return created
  }

  const deleteHabit = async (id: string) => {
    if (isDemoMode.value) {
      const addedWithout = demoHabitsOverlay.value.added.filter(habit => habit.id !== id)
      const removed = demoHabitsOverlay.value.removed.includes(id)
        ? demoHabitsOverlay.value.removed
        : [...demoHabitsOverlay.value.removed, id]
      demoHabitsOverlay.value = { added: addedWithout, removed }
      rebuildDemoHabits()
      return
    }
    await $fetch(`/api/habits/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return {
    items,
    loading,
    error,
    refresh,
    createFromModal,
    deleteHabit
  }
}
