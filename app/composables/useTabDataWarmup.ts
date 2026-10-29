import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload'
import { journalViewRange } from '~/utils/journalViewRange'

const TAB_ROUTES = ['/app/journal', '/app/habits', '/app/story']

// Once per signed-in account, while the app is idle, load what the Journal, Habits and My Story tabs show first
// into their shared stores, so a first visit renders content instead of a skeleton. Each owner's loader skips
// covered or fresh data and joins in-flight requests, so a tab opened mid-warm-up shares the same request.
// Called by the default layout, which hosts both the web and the mobile shell.
export function useTabDataWarmup() {
  const { ready: authReady } = useAuthBootstrap()
  const user = useSupabaseUser()
  const warmedFor = useState<string | null>('tab-warmup:account', () => null)
  const { useMobileShell } = useMobileShellRuntime()
  const { journalMobileView, weekStartsOn } = useUserPreferences()
  const journalScope = useJournalScope()
  const mobileJournalScope = useMobileJournalBrowseScope()
  const journalToday = useExampleTodayKey()
  const habitsToday = useTodayKeyState()
  const journal = useJournalData()
  const story = useStoryData()
  const habitsApi = useHabitsApi()
  const habitEntries = useHabitEntries()

  const journalRange = () => {
    if (!useMobileShell.value) {
      return journalViewRange({ year: journalScope.year.value, month: journalScope.month.value,
        today: journalToday.value, monthView: journalScope.showMonths.value })
    }
    const list = journalMobileView.value === 'list'
    return journalViewRange({
      year: list ? mobileJournalScope.listYear.value : mobileJournalScope.calendarYear.value,
      month: mobileJournalScope.listMonth.value,
      today: journalToday.value,
      monthView: list
    })
  }

  // One tab at a time, so the warm-up never competes with the current page's own requests.
  const warm = async () => {
    for (const path of TAB_ROUTES) void preloadRouteComponents(path).catch(() => undefined)
    await story.load({ silent: true }).catch(() => undefined)
    try {
      await habitsApi.refresh({ silent: true })
      const requests = buildHabitEntryPreloadRequests(habitsApi.items.value ?? [], habitsToday.value, weekStartsOn.value)
      await Promise.allSettled(requests.map(request => habitEntries.fetchEntries(request.ids, { from: request.from, to: request.to })))
    } catch { /* The Habits page loads on its own when opened. */ }
    await journal.loadData({ silent: true, range: journalRange() }).catch(() => undefined)
  }

  onMounted(() => {
    watch([authReady, () => user.value?.id ?? user.value?.sub ?? null], ([ready, accountId]) => {
      if (!ready || !accountId || warmedFor.value === accountId) return
      // Respect the OS / browser data saver: tabs then load when opened, as before.
      if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
      warmedFor.value = accountId
      const run = () => { if (warmedFor.value === accountId) void warm() }
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 5000 })
      else setTimeout(run, 2500)
    }, { immediate: true })
  })
}
