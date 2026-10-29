type StoredMonthDisclosure = {
  open: boolean
  changedAt: number
}

type StoredMonthDisclosures = Record<string, StoredMonthDisclosure>

const STORAGE_PREFIX = 'all-my-days.journal.mobile-month-summaries.v1'
const MAX_STORED_MONTHS = 120

const userKey = (user: unknown) => {
  if (!user || typeof user !== 'object') return 'anonymous'
  const value = user as { sub?: unknown; id?: unknown }
  const id = value.sub ?? value.id
  return typeof id === 'string' && id.trim() ? id : 'anonymous'
}

const storageKey = (id: string) => `${STORAGE_PREFIX}.${id}`

const readStoredState = (id: string): StoredMonthDisclosures => {
  if (!import.meta.client) return {}
  try {
    const raw = localStorage.getItem(storageKey(id))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return Object.fromEntries(Object.entries(parsed).flatMap(([key, value]) => {
      if (!/^\d{4}-\d{2}$/.test(key) || !value || typeof value !== 'object') return []
      const candidate = value as Partial<StoredMonthDisclosure>
      if (typeof candidate.open !== 'boolean' || typeof candidate.changedAt !== 'number') return []
      return [[key, { open: candidate.open, changedAt: candidate.changedAt }]]
    }))
  } catch {
    return {}
  }
}

const pruneState = (value: StoredMonthDisclosures) => Object.fromEntries(
  Object.entries(value)
    .sort(([, left], [, right]) => right.changedAt - left.changedAt)
    .slice(0, MAX_STORED_MONTHS)
)

export function useMobileJournalMonthDisclosure() {
  const user = useSupabaseUser()
  const userId = computed(() => userKey(user.value))
  const activeUser = useState('journal.mobile-month-summaries.user', () => '')
  const state = useState<StoredMonthDisclosures>('journal.mobile-month-summaries.state', () => ({}))
  const ready = useState('journal.mobile-month-summaries.ready', () => false)

  const hydrate = (id: string) => {
    activeUser.value = id
    state.value = readStoredState(id)
    ready.value = true
  }

  onMounted(() => hydrate(userId.value))
  watch(userId, id => {
    if (!import.meta.client) return
    if (id !== activeUser.value) hydrate(id)
  })

  const isOpen = (monthKey: string, isCurrent: boolean) => (
    state.value[monthKey]?.open ?? isCurrent
  )

  const setOpen = (monthKey: string, isCurrent: boolean, open: boolean) => {
    const fallback = isCurrent
    const next = { ...state.value }
    if (open === fallback) Reflect.deleteProperty(next, monthKey)
    else next[monthKey] = { open, changedAt: Date.now() }
    state.value = pruneState(next)
    if (!import.meta.client || !activeUser.value) return
    try {
      localStorage.setItem(storageKey(activeUser.value), JSON.stringify(state.value))
    } catch {
      // Disclosure state is optional; storage denial must not affect the journal.
    }
  }

  return { ready: readonly(ready), isOpen, setOpen }
}
