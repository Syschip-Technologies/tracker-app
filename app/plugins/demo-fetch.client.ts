import type { FetchOptions } from 'ofetch'
import type { AppData, DayEntry } from '~~/lib/domain/appData'
import { mergeJournalDayMetadata } from '~~/lib/domain/journal'
import type { HabitCreateInput, Habit } from '~~/lib/domain/habits'
import {
  loadDemoHabitsOverlay,
  loadDemoJournalOverlay,
  saveDemoHabitsOverlay,
  saveDemoJournalOverlay
} from '~~/app/utils/demoClient'

export default defineNuxtPlugin(() => {
  if (import.meta.server) return;
  const nuxtApp = useNuxtApp()
  const { isDemoMode } = useDemoMode()
  const originalFetch = nuxtApp.$fetch as typeof $fetch

  const demoStores = useDemoStoreState()
  const { journalBase, journalOverlay, habitsBase, habitsOverlay } = demoStores
  if (Object.keys(journalOverlay.value).length === 0) journalOverlay.value = loadDemoJournalOverlay()
  if (habitsOverlay.value.added.length === 0 && habitsOverlay.value.removed.length === 0) habitsOverlay.value = loadDemoHabitsOverlay()
  const user = useSupabaseUser()

  const exitDemoLocally = async () => {
    try {
      await $fetch('/api/demo/exit', { method: 'POST' })
    } catch (err) {
      if (import.meta.dev) console.warn('[demo] failed to exit server-side', err)
    }
    resetDemoStores(demoStores)
    clearDemoClientCaches()
  }

  watch(
    () => (user.value as any)?.sub ?? (user.value as any)?.id ?? null,
    async (uid) => {
      // If a real user signs in while demo cookie is set, immediately exit demo and clear overlays.
      if (uid && isDemoMode.value) {
        await exitDemoLocally()
      }
      // If the user signs out, also clear any lingering demo overlays.
      if (!uid) {
        resetDemoStores(demoStores)
      }
    }
  )

  const buildHabitFromCreate = (payload: HabitCreateInput): Habit => {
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
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      archivePeriods: [],
      hasEntries: false,
      currentConfig: {
        id: `${habitId}-config`,
        habitId,
        effectiveFrom,
        trackingMode: payload.config.trackingMode,
        direction: payload.config.direction ?? 'at-least',
        boolean: payload.config.boolean ?? null,
        measured: payload.config.measured ?? null,
        createdAt: now,
        updatedAt: now
      }
    }
  }

  const mergeJournal = (base: AppData): AppData => {
    journalBase.value = base
    const overlayEntries = journalOverlay.value
    const overlayList = Object.entries(overlayEntries)
      .filter(([, entry]) => entry)
      .map(([, entry]) => entry as DayEntry)
    const deletedDates = new Set(
      Object.entries(overlayEntries)
        .filter(([, entry]) => entry === null)
        .map(([date]) => date)
    )
    const replacedDates = new Set(overlayList.map((entry) => entry.date))
    const filtered = base.days.filter(day => !deletedDates.has(day.date) && !replacedDates.has(day.date))
    const mergedDays = [...filtered, ...overlayList].sort((a, b) => a.date.localeCompare(b.date))
    return { version: base.version, days: mergedDays, habits: base.habits }
  }

  const mergeHabits = (base: Habit[]): Habit[] => {
    habitsBase.value = base
    const removed = new Set(habitsOverlay.value.removed)
    const added = habitsOverlay.value.added.filter(habit => !removed.has(habit.id))
    const baseFiltered = base.filter(habit => !removed.has(habit.id))
    return [...baseFiltered, ...added]
  }

  const applyJournalWrite = (dateKey: string, patch: Partial<DayEntry>) => {
    const now = new Date().toISOString()
    const baseEntry = journalOverlay.value[dateKey] ?? journalBase.value?.days.find(day => day.date === dateKey)

    const fallbackEntry: DayEntry = baseEntry
      ? { ...baseEntry }
      : {
          date: dateKey,
          text: '',
          journalEntry: null,
          color: 'neutral',
          statusSelections: {},
          tagIds: [],
          completedHabits: [],
          mediaCount: 0,
          createdAt: now,
          updatedAt: now
        }

    const metadata = mergeJournalDayMetadata(fallbackEntry, {
      color: patch.color,
      statusSelections: patch.statusSelections,
      tagIds: patch.tagIds
    })

    const completedHabits = patch.completedHabits !== undefined
      ? Array.from(new Set(patch.completedHabits.filter((habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0)))
      : [...fallbackEntry.completedHabits]

    const updatedEntry: DayEntry = {
      ...fallbackEntry,
      text: patch.text !== undefined ? patch.text : fallbackEntry.text ?? '',
      journalEntry: patch.journalEntry !== undefined ? patch.journalEntry : fallbackEntry.journalEntry ?? null,
      color: metadata.color,
      statusSelections: metadata.statusSelections,
      tagIds: metadata.tagIds,
      completedHabits,
      createdAt: fallbackEntry.createdAt ?? now,
      updatedAt: now
    }

    const hasContent =
      updatedEntry.text.trim().length > 0 ||
      (updatedEntry.journalEntry ?? '').trim().length > 0 ||
      updatedEntry.completedHabits.length > 0 ||
      Object.keys(updatedEntry.statusSelections).length > 0 ||
      updatedEntry.tagIds.length > 0

      if (!hasContent) {
      const existsInBase = journalBase.value?.days.some(day => day.date === dateKey)
      if (existsInBase) {
        journalOverlay.value = { ...journalOverlay.value, [dateKey]: null }
      } else {
        const { [dateKey]: _removed, ...rest } = journalOverlay.value
        journalOverlay.value = rest
      }
      saveDemoJournalOverlay(journalOverlay.value)
      return null
    }

    journalOverlay.value = { ...journalOverlay.value, [dateKey]: updatedEntry }
    saveDemoJournalOverlay(journalOverlay.value)
    return updatedEntry
  }

  const applyHabitCreate = (payload: HabitCreateInput) => {
    const habit = buildHabitFromCreate(payload)
    const overlay = habitsOverlay.value
    const filteredAdded = overlay.added.filter(existing => existing.id !== habit.id)
    habitsOverlay.value = {
      added: [...filteredAdded, habit],
      removed: overlay.removed.filter(id => id !== habit.id)
    }
    saveDemoHabitsOverlay(habitsOverlay.value)
    return habit
  }

  const applyHabitDelete = (habitId?: string) => {
    if (!habitId) return { ok: true }
    const overlay = habitsOverlay.value
    const addedWithout = overlay.added.filter(habit => habit.id !== habitId)
    const removed = overlay.removed.includes(habitId) ? overlay.removed : [...overlay.removed, habitId]
    habitsOverlay.value = { added: addedWithout, removed }
    saveDemoHabitsOverlay(habitsOverlay.value)
    return { ok: true }
  }

  nuxtApp.$fetch = (async (request: Parameters<typeof $fetch>[0], options: FetchOptions = {}) => {
    const method = (options.method || 'GET').toUpperCase()
    const url = typeof request === 'string' ? request : request.toString()

    if (!isDemoMode.value) {
      return originalFetch(request, options as any)
    }

    if (method === 'GET') {
      if (url.startsWith('/api/app-data')) {
        const base = await originalFetch<AppData>(request, options as any)
        return mergeJournal(base)
      }
      if (url.startsWith('/api/habits')) {
        const base = await originalFetch<Habit[]>(request, options as any)
        return mergeHabits(base)
      }
      return originalFetch(request, options as any)
    }

    if (url.startsWith('/api/day/')) {
      const dateKey = url.split('/').pop() ?? ''
      const entry = applyJournalWrite(dateKey, (options.body ?? {}) as Partial<DayEntry>)
      return entry ?? null
    }

    if (url === '/api/habits' && method === 'POST') {
      return applyHabitCreate((options.body ?? {}) as HabitCreateInput)
    }

    if (url.startsWith('/api/habits/') && method === 'DELETE') {
      const habitId = url.split('/').pop()
      return applyHabitDelete(habitId)
    }

    return { ok: true }
  }) as typeof $fetch
})
