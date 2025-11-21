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
    measurement?: Record<string, unknown>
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
    } catch (e) {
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
      const m = habit.tracking.measurement || {}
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
        goalParts?: Record<string, unknown>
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
        if (m.format === 'minutes' || m.format === 'hours' || m.timeFormat === 'minutes' || m.timeFormat === 'hours') {
          out.timeFormat = (m.timeFormat || m.format)
          out.goalValue = Number(m.goal?.value ?? m.goalValue ?? 0)
          out.goalUnit = (m.goal?.unit || out.unit)
        } else {
          out.timeFormat = (m.timeFormat || m.format)
          if (m.parts) out.goalParts = m.parts
          else if (m.goal?.parts) out.goalParts = m.goal.parts
        }
      } else if (cat === 'count') {
        out.everyCount = m.count?.amount ?? m.count?.everyCount
        out.countLabelSingular = m.count?.labels?.singular
        out.countLabelPlural = m.count?.labels?.plural
        out.customCountLabel = Boolean(m.count?.labels && (m.count.labels.singular || m.count.labels.plural))
      } else {
        if (m.goal?.value != null) out.goalValue = Number(m.goal.value)
        if (m.goal?.unit) out.goalUnit = m.goal.unit
      }
      base.config.measured = out
      base.config.effectiveFrom = habit.startDate
    }
    return base
  }

  const measuredGoalSignature = (cfg?: HabitConfigInput['measured']) => {
    if (!cfg) return 'none';
    const partsSig = cfg.goalParts ? JSON.stringify(cfg.goalParts) : '';
    const valueSig = cfg.goalValue != null ? `${cfg.goalValue}` : '';
    const unitSig = cfg.goalUnit || cfg.unit || '';
    const fmt = cfg.timeFormat || '';
    return [cfg.category, fmt, valueSig, unitSig, partsSig].join('|');
  };

  const updateHabitFromModal = async (
    habitId: string,
    modalHabit: ModalHabit,
    opts: { applyScope?: 'future' | 'history'; original?: HabitV2 }
  ) => {
    const orig = opts.original;
    const patch: Partial<HabitCreateInput> = {};

    if (orig) {
      if (modalHabit.title && modalHabit.title !== orig.title) patch.title = modalHabit.title;
      if (modalHabit.endDate !== undefined && modalHabit.endDate !== orig.endDate) patch.endDate = modalHabit.endDate ?? null;
      if (modalHabit.missedEntryMode && modalHabit.missedEntryMode !== orig.missedEntryMode) {
        patch.missedEntryMode = modalHabit.missedEntryMode;
      }
    } else {
      patch.title = modalHabit.title;
      patch.endDate = modalHabit.endDate ?? null;
      patch.missedEntryMode = modalHabit.missedEntryMode;
    }

    if (Object.keys(patch).length > 0) {
      await $fetch(`/api/habits/${habitId}`, { method: 'PUT', body: patch });
    }

    // Config version only for measured goal changes (others are locked after entries)
    if (modalHabit.tracking.mode === 'measured') {
      const nextCreate = mapModalToCreate(modalHabit);
      const nextConfig = nextCreate.config;
      nextConfig.applyScope = opts.applyScope ?? 'future';
      nextConfig.effectiveFrom = nextConfig.effectiveFrom ?? orig?.startDate;

      const currentMeasured = orig?.currentConfig?.measured;
      const currentSignature = measuredGoalSignature(currentMeasured ? {
        ...currentMeasured,
        goalUnit: currentMeasured.goalUnit ?? currentMeasured.unit
      } as any : undefined);
      const nextSignature = measuredGoalSignature(nextConfig.measured);

      const goalChanged = currentSignature !== nextSignature;

      if (goalChanged) {
        await $fetch(`/api/habits/${habitId}/configs`, { method: 'POST', body: nextConfig });
      }
    }

    await refresh();
    return items.value.find((h) => h.id === habitId) || null;
  };

  const createFromModal = async (modalHabit: ModalHabit) => {
    const payload = mapModalToCreate(modalHabit)
    const created = await $fetch<HabitV2>('/api/habits', { method: 'POST', body: payload })
    await refresh()
    return created
  }

  const deleteHabit = async (id: string) => {
    await $fetch(`/api/habits/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return {
    items,
    loading,
    error,
    refresh,
    createFromModal,
    deleteHabit,
    updateHabitFromModal
  }
}
