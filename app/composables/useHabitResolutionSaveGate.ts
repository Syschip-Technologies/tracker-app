import type { HabitLogIdleEvent, HabitLogMutationEvent } from '~/types/habitMotion'

type HabitLogIdentity = HabitLogIdleEvent

type ActiveHabitLog = HabitLogIdentity & {
  latestMutationId: string | null
  settledMutationId: string | null
  hasSuccessfulSave: boolean
  overlayClosed: boolean
  editorIdle: boolean
}

const matches = (active: ActiveHabitLog | null, event: HabitLogIdentity) => (
  active?.habitId === event.habitId && active.dateKey === event.dateKey
)

export function useHabitResolutionSaveGate(
  onReady: (identity: HabitLogIdentity) => void,
  onFinished?: () => void
) {
  let active: ActiveHabitLog | null = null

  const releaseIfReady = () => {
    if (!active?.overlayClosed || !active.editorIdle || active.latestMutationId !== active.settledMutationId) return
    const completed = active
    active = null
    try {
      if (completed.hasSuccessfulSave) onReady({ habitId: completed.habitId, dateKey: completed.dateKey })
    } finally {
      onFinished?.()
    }
  }

  const begin = (identity: HabitLogIdentity) => {
    active = {
      ...identity,
      latestMutationId: null,
      settledMutationId: null,
      hasSuccessfulSave: false,
      overlayClosed: false,
      editorIdle: true
    }
  }

  const noteMutation = (event: HabitLogMutationEvent) => {
    if (!matches(active, event)) return
    active!.latestMutationId = event.mutationId
    active!.settledMutationId = null
    active!.editorIdle = false
  }

  const settle = (event: HabitLogMutationEvent, success: boolean) => {
    if (!matches(active, event)) return
    if (event.mutationId !== active!.latestMutationId) return
    if (success) active!.hasSuccessfulSave = true
    active!.settledMutationId = event.mutationId
    releaseIfReady()
  }

  const markIdle = (event: HabitLogIdleEvent) => {
    if (!matches(active, event)) return
    active!.editorIdle = true
    releaseIfReady()
  }

  const finishOverlay = () => {
    if (!active) return
    active.overlayClosed = true
    releaseIfReady()
  }

  const cancel = () => { active = null }

  return { begin, noteMutation, settle, markIdle, finishOverlay, cancel }
}
