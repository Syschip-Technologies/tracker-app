type MobileJournalBrowseState = {
  listYear: number
  listMonth: number
  calendarYear: number
}

const STORAGE_PREFIX = 'all-my-days.journal.mobile-browse.v1'

const userKey = (user: unknown) => {
  if (!user || typeof user !== 'object') return 'anonymous'
  const value = user as { sub?: unknown, id?: unknown }
  const id = value.sub ?? value.id
  return typeof id === 'string' && id.trim() ? id : 'anonymous'
}

const storageKey = (id: string) => `${STORAGE_PREFIX}.${id}`

const clampYear = (value: unknown, currentYear: number) => {
  const parsed = Number(value)
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1900), currentYear) : currentYear
}

const clampMonth = (value: unknown, year: number, currentYear: number, currentMonth: number) => {
  const parsed = Number(value)
  const month = Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 12) : currentMonth
  return year === currentYear ? Math.min(month, currentMonth) : month
}

const defaultState = (currentYear: number, currentMonth: number): MobileJournalBrowseState => ({
  listYear: currentYear,
  listMonth: currentMonth,
  calendarYear: currentYear
})

const normalizeState = (
  value: Partial<MobileJournalBrowseState> | null,
  currentYear: number,
  currentMonth: number
): MobileJournalBrowseState => {
  const listYear = clampYear(value?.listYear, currentYear)
  return {
    listYear,
    listMonth: clampMonth(value?.listMonth, listYear, currentYear, currentMonth),
    calendarYear: clampYear(value?.calendarYear, currentYear)
  }
}

const readState = (id: string, currentYear: number, currentMonth: number) => {
  if (!import.meta.client) return defaultState(currentYear, currentMonth)
  try {
    const raw = sessionStorage.getItem(storageKey(id))
    return normalizeState(raw ? JSON.parse(raw) as Partial<MobileJournalBrowseState> : null, currentYear, currentMonth)
  } catch {
    return defaultState(currentYear, currentMonth)
  }
}

export function useMobileJournalBrowseScope() {
  const today = useTodayDateParts()
  const user = useSupabaseUser()
  const currentYear = computed(() => today.value.year)
  const currentMonth = computed(() => today.value.month)
  const userId = computed(() => userKey(user.value))
  const activeUser = useState('journal.mobile-browse.user', () => '')
  const state = useState<MobileJournalBrowseState>('journal.mobile-browse.state', () => (
    defaultState(currentYear.value, currentMonth.value)
  ))

  const persist = () => {
    if (!import.meta.client || !activeUser.value) return
    try {
      sessionStorage.setItem(storageKey(activeUser.value), JSON.stringify(state.value))
    } catch {
      // Browsing position is optional; storage denial must not affect Journal.
    }
  }

  const hydrate = (id: string) => {
    activeUser.value = id
    state.value = readState(id, currentYear.value, currentMonth.value)
  }

  // Hydrate synchronously on the client so the journal loads the remembered
  // period directly instead of briefly requesting the current month first.
  if (import.meta.client && activeUser.value !== userId.value) hydrate(userId.value)

  watch(userId, (id) => {
    if (!import.meta.client || id === activeUser.value) return
    hydrate(id)
  })

  const setListCursor = (year: number, month: number) => {
    const listYear = clampYear(year, currentYear.value)
    const listMonth = clampMonth(month, listYear, currentYear.value, currentMonth.value)
    if (state.value.listYear === listYear && state.value.listMonth === listMonth) return
    state.value = { ...state.value, listYear, listMonth }
    persist()
  }

  const setCalendarYear = (year: number) => {
    const calendarYear = clampYear(year, currentYear.value)
    if (state.value.calendarYear === calendarYear) return
    state.value = { ...state.value, calendarYear }
    persist()
  }

  return {
    listYear: computed(() => state.value.listYear),
    listMonth: computed(() => state.value.listMonth),
    calendarYear: computed(() => state.value.calendarYear),
    setListCursor,
    setCalendarYear
  }
}
