import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'
import { clearDemoClientCaches } from '~/app/utils/demoClient'

export function useDemoMode() {
  const flag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const exitLoading = useState('demo:exit-loading', () => false)

  const isDemoMode = computed(() => {
    const expiresAt = Number(flag.value ?? '')
    return Number.isFinite(expiresAt) && expiresAt > Date.now()
  })

  const exitDemo = async () => {
    if (exitLoading.value) return
    exitLoading.value = true
    try {
      await $fetch('/api/demo/exit', { method: 'POST' })
      flag.value = null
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
