import type { Habit, HabitConfigVersion } from './habits'

/**
 * Resolve the configuration that owns a calendar date.
 *
 * `effectiveFrom` is the authoritative business date. `createdAt` only breaks
 * ties between versions that intentionally share an effective date (for
 * example, an "apply to entire history" edit).
 */
export function resolveHabitConfigForDate(
  configs: readonly HabitConfigVersion[],
  dateKey: string,
  fallback: HabitConfigVersion | null = null
): HabitConfigVersion | null {
  let resolved: HabitConfigVersion | null = null
  let earliest: HabitConfigVersion | null = null

  for (const config of configs) {
    const createdAt = config.createdAt ?? ''
    const earliestCreatedAt = earliest?.createdAt ?? ''
    if (
      !earliest
      || config.effectiveFrom < earliest.effectiveFrom
      || (config.effectiveFrom === earliest.effectiveFrom && createdAt > earliestCreatedAt)
      || (
        config.effectiveFrom === earliest.effectiveFrom
        && createdAt === earliestCreatedAt
        && config.id > earliest.id
      )
    ) {
      earliest = config
    }

    if (config.effectiveFrom > dateKey) continue
    if (!resolved) {
      resolved = config
      continue
    }

    const resolvedCreatedAt = resolved.createdAt ?? ''
    if (
      config.effectiveFrom > resolved.effectiveFrom
      || (config.effectiveFrom === resolved.effectiveFrom && createdAt > resolvedCreatedAt)
      || (
        config.effectiveFrom === resolved.effectiveFrom
        && createdAt === resolvedCreatedAt
        && config.id > resolved.id
      )
    ) {
      resolved = config
    }
  }

  // A malformed legacy row can predate the first effective date. In that case
  // the earliest known version is safer than applying today's configuration.
  return resolved ?? earliest ?? fallback
}

export function habitWithConfig(habit: Habit, config: HabitConfigVersion | null): Habit {
  return { ...habit, currentConfig: config }
}
