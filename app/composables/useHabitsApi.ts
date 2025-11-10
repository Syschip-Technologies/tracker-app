import type { HabitCreateInput, HabitConfigInput, HabitV2 } from '~/lib/domain/habits'

export type ModalHabit = {
  title: string
  startDate: string
  endDate?: string | null
  missedEntryMode: 'neutral' | 'not-done'
  frequency?: { count: number, interval: number, unit: 'day'|'week'|'month' }
  tracking: {
    mode: 'boolean' | 'measured'
    direction?: 'at-least'|'at-most'
    measurement?: any
  }
}

export function useHabitsApi() {
  const items = useState<HabitV2[]>('habits.api.items', () => [])
  const loading = useState<boolean>('habits.api.loading', () => false)
  const error = useState<string | null>('habits.api.error', () => null)

  const refresh = async () => {
    loading.value = true
    error.value = null
    try {
      const res = await $fetch<HabitV2[]>('/api/habits')
      items.value = res
    } catch (e: any) {
      error.value = e?.data ?? e?.message ?? 'Failed to load habits'
    } finally {
      loading.value = false
    }
  }

  const mapModalToCreate = (habit: ModalHabit): HabitCreateInput => {
    const mode = habit.tracking.mode
    const base: HabitCreateInput = {
      title: habit.title,
      startDate: habit.startDate,
      endDate: habit.endDate ?? null || undefined,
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
      const m = habit.tracking.measurement || {}
      const cat = m.category as string
      const cadence = m.cadence || { interval: 1, unit: 'day' }
      const direction = (m.goal?.direction ?? habit.tracking.direction ?? 'at-least') as 'at-least'|'at-most'
      base.config.direction = direction
      const out: any = {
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

  const createFromModal = async (modalHabit: ModalHabit) => {
    const payload = mapModalToCreate(modalHabit)
    const created = await $fetch<HabitV2>('/api/habits', { method: 'POST', body: payload })
    // optimistic update
    items.value = [created, ...items.value]
    return created
  }

  const deleteHabit = async (id: string) => {
    await $fetch(`/api/habits/${id}`, { method: 'DELETE' })
    items.value = items.value.filter(h => h.id !== id)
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

