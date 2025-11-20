import type { FetchOptions } from 'ofetch'
import type { AppData, DayEntry } from '~/lib/domain/appData'
import type { HabitCreateInput, HabitV2 } from '~/lib/domain/habits'

export default defineNuxtPlugin(() => {
  if (import.meta.server) return;
  const nuxtApp = useNuxtApp()
  const { isDemoMode } = useDemoMode()
  const originalFetch = nuxtApp.$fetch

  const diaryBase = useState<AppData | null>('demo:diary-base', () => null)
  const diaryOverlay = useState<Record<string, DayEntry | null>>('demo:diary-overlay', () => ({}))
  const habitsBase = useState<HabitV2[] | null>('demo:habits-base', () => null)
  const habitsOverlay = useState<{ added: HabitV2[]; removed: string[] }>('demo:habits-overlay', () => ({ added: [], removed: [] }))
  const user = useSupabaseUser()

  const exitDemoLocally = async () => {
    try {
      await $fetch('/api/demo/exit', { method: 'POST' })
    } catch (err) {
      if (import.meta.dev) console.warn('[demo] failed to exit server-side', err)
    }
    resetDemoStores()
    clearDemoClientCaches()
  }

  watch(
    () => user.value?.id,
    async (uid) => {
      // If a real user signs in while demo cookie is set, immediately exit demo and clear overlays.
      if (uid && isDemoMode.value) {
        await exitDemoLocally()
      }
      // If the user signs out, also clear any lingering demo overlays.
      if (!uid) {
        resetDemoStores()
      }
    }
  )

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

  const mergeDiary = (base: AppData): AppData => {
    diaryBase.value = base
    const overlayEntries = diaryOverlay.value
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

  const mergeHabits = (base: HabitV2[]): HabitV2[] => {
    habitsBase.value = base
    const removed = new Set(habitsOverlay.value.removed)
    const added = habitsOverlay.value.added.filter(habit => !removed.has(habit.id))
    const baseFiltered = base.filter(habit => !removed.has(habit.id))
    return [...baseFiltered, ...added]
  }

  const applyDiaryWrite = (dateKey: string, patch: Partial<DayEntry>) => {
    const now = new Date().toISOString()
    const baseEntry = diaryOverlay.value[dateKey] ?? diaryBase.value?.days.find(day => day.date === dateKey)

    const fallbackEntry: DayEntry = baseEntry
      ? { ...baseEntry }
      : {
          date: dateKey,
          text: '',
          diaryEntry: null,
          color: 'neutral',
          completedHabits: [],
          createdAt: now,
          updatedAt: now
        }

    const completedHabits = patch.completedHabits !== undefined
      ? Array.from(new Set(patch.completedHabits.filter((habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0)))
      : [...fallbackEntry.completedHabits]

    const updatedEntry: DayEntry = {
      ...fallbackEntry,
      text: patch.text !== undefined ? patch.text : fallbackEntry.text ?? '',
      diaryEntry: patch.diaryEntry !== undefined ? patch.diaryEntry : fallbackEntry.diaryEntry ?? null,
      color: patch.color ?? fallbackEntry.color ?? 'neutral',
      completedHabits,
      createdAt: fallbackEntry.createdAt ?? now,
      updatedAt: now
    }

    const hasContent =
      updatedEntry.text.trim().length > 0 ||
      (updatedEntry.diaryEntry ?? '').trim().length > 0 ||
      updatedEntry.completedHabits.length > 0 ||
      updatedEntry.color !== 'neutral'

    if (!hasContent) {
      const existsInBase = diaryBase.value?.days.some(day => day.date === dateKey)
      if (existsInBase) {
        diaryOverlay.value = { ...diaryOverlay.value, [dateKey]: null }
      } else {
        const { [dateKey]: _removed, ...rest } = diaryOverlay.value
        diaryOverlay.value = rest
      }
      return null
    }

    diaryOverlay.value = { ...diaryOverlay.value, [dateKey]: updatedEntry }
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
    return habit
  }

  const applyHabitDelete = (habitId?: string) => {
    if (!habitId) return { ok: true }
    const overlay = habitsOverlay.value
    const addedWithout = overlay.added.filter(habit => habit.id !== habitId)
    const removed = overlay.removed.includes(habitId) ? overlay.removed : [...overlay.removed, habitId]
    habitsOverlay.value = { added: addedWithout, removed }
    return { ok: true }
  }

  nuxtApp.$fetch = (async (request: RequestInfo | URL, options: FetchOptions = {}) => {
    const method = (options.method || 'GET').toUpperCase()
    const url = typeof request === 'string' ? request : request.toString()

    if (!isDemoMode.value) {
      return originalFetch(request, options)
    }

    if (method === 'GET') {
      if (url.startsWith('/api/app-data')) {
        const base = await originalFetch<AppData>(request, options)
        return mergeDiary(base)
      }
      if (url.startsWith('/api/habits')) {
        const base = await originalFetch<HabitV2[]>(request, options)
        return mergeHabits(base)
      }
      return originalFetch(request, options)
    }

    if (url.startsWith('/api/day/')) {
      const dateKey = url.split('/').pop() ?? ''
      const entry = applyDiaryWrite(dateKey, (options.body ?? {}) as Partial<DayEntry>)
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
