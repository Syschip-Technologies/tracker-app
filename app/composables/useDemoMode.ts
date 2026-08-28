import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'
import type { AppData, DayEntry } from '~~/lib/domain/appData'
import type { Habit } from '~~/lib/domain/habits'
import { clearDemoClientCaches } from '#imports'

export function useDemoStoreState() {
  return {
    journalBase: useState<AppData | null>('demo:journal-base', () => null),
    journalOverlay: useState<Record<string, DayEntry | null>>('demo:journal-overlay', () => ({})),
    habitsBase: useState<Habit[] | null>('demo:habits-base', () => null),
    habitsOverlay: useState<{ added: Habit[], removed: string[] }>('demo:habits-overlay', () => ({ added: [], removed: [] }))
  }
}

export const resetDemoStores = (stores: ReturnType<typeof useDemoStoreState>) => {
  stores.journalBase.value = null
  stores.journalOverlay.value = {}
  stores.habitsBase.value = null
  stores.habitsOverlay.value = { added: [], removed: [] }
  clearDemoClientCaches()
}

export function useDemoMode() {
  const flag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const exitLoading = useState('demo:exit-loading', () => false)
  const user = useSupabaseUser()
  const demoStores = useDemoStoreState()

  const isDemoMode = computed(() => {
    // Demo mode only applies when we are not authenticated via Supabase.
    // If a real user is logged in, we should persist preferences normally.
    if (user.value?.id || (user.value as any)?.sub) {
      return false
    }
    const expiresAt = Number(flag.value ?? '')
    return Number.isFinite(expiresAt) && expiresAt > Date.now()
  })

  const exitDemo = async () => {
    if (exitLoading.value) return
    exitLoading.value = true
    try {
      await $fetch('/api/demo/exit', { method: 'POST', credentials: 'include' })
      flag.value = null
      resetDemoStores(demoStores)
      clearDemoClientCaches()
      await navigateTo('/login', { replace: true })
    } catch (err) {
      console.error('[demo] failed to exit demo mode', err)
    } finally {
      exitLoading.value = false
    }
  }

  return {
    isDemoMode,
    exitDemo,
    exitingDemo: exitLoading
  }
}
