const MOBILE_SHELL_PREVIEW_ROUTE = '/app/mobile-shell-preview'
const LEGACY_MOBILE_SHELL_PREVIEW_KEY = 'tracker.mobile.shell.preview.v1'

function queryToPreview(value: unknown): boolean | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === undefined || raw === null) return null

  const normalized = String(raw).toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return null
}

export function isMobileShellPreviewRoute(path: string, queryValue: unknown): boolean {
  const queryPreference = queryToPreview(queryValue)
  if (queryPreference !== null) return queryPreference
  return path === MOBILE_SHELL_PREVIEW_ROUTE
}

export function useMobileShellRuntime() {
  const route = useRoute()

  const routePreview = computed(() => isMobileShellPreviewRoute(route.path, route.query.mobileShell))

  const isNative = computed(() => import.meta.client && isCapacitorNativeRuntime())
  const isPreview = computed(() => routePreview.value)
  const useMobileShell = computed(() => isNative.value || isPreview.value)

  if (import.meta.client) {
    const nuxtApp = useNuxtApp() as unknown as { __mobileShellEffectsReady?: boolean }
    if (!nuxtApp.__mobileShellEffectsReady) {
      nuxtApp.__mobileShellEffectsReady = true
      try {
        localStorage.removeItem(LEGACY_MOBILE_SHELL_PREVIEW_KEY)
      } catch {
        // Storage may be unavailable in a restricted browser context.
      }
      watchEffect(() => {
        document.documentElement.classList.toggle('is-mobile-shell-preview', isPreview.value)
      })
    }
  }

  return {
    isNative,
    isPreview,
    useMobileShell
  }
}
