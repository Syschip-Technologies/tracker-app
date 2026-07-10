const MOBILE_SHELL_PREVIEW_KEY = 'tracker.mobile.shell.preview.v1'

function queryToPreview(value: unknown): boolean | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === undefined || raw === null) return null

  const normalized = String(raw).toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return null
}

export function useMobileShellRuntime() {
  const route = useRoute()
  const preview = useState('mobile.shell.preview', () => queryToPreview(route.query.mobileShell) === true)
  const initialized = useState('mobile.shell.preview.initialized', () => false)

  const applyPreviewPreference = () => {
    if (!import.meta.client) return

    const queryPreference = queryToPreview(route.query.mobileShell)
    if (queryPreference !== null) {
      preview.value = queryPreference
      localStorage.setItem(MOBILE_SHELL_PREVIEW_KEY, queryPreference ? '1' : '0')
    } else if (!initialized.value) {
      preview.value = localStorage.getItem(MOBILE_SHELL_PREVIEW_KEY) === '1'
    }

    initialized.value = true
    document.documentElement.classList.toggle('is-mobile-shell-preview', preview.value)
  }

  if (import.meta.client) {
    applyPreviewPreference()
    onMounted(applyPreviewPreference)
    watch(() => route.query.mobileShell, applyPreviewPreference)
    watch(preview, (enabled) => {
      document.documentElement.classList.toggle('is-mobile-shell-preview', enabled)
    })
  }

  const queryPreference = computed(() => queryToPreview(route.query.mobileShell))
  const isNative = computed(() => import.meta.client && isCapacitorNativeRuntime())
  const isPreview = computed(() => queryPreference.value ?? (import.meta.client && preview.value))
  const useMobileShell = computed(() => isNative.value || isPreview.value)

  return {
    isNative,
    isPreview,
    useMobileShell
  }
}
