import { App } from '@capacitor/app'

// Media paths stay canonical (/api/media/<id>[/thumb|/display]) in all data. The web loads them same-origin with
// its session cookie. Native builds run cross-origin with bearer auth, which <img>/<video> cannot send, so they
// render media through a signed, short-lived access token (server/utils/mediaAccess.ts). The token is reactive
// state: renewing it, on a timer or on resume, re-renders every media URL with the fresh one.
const MEDIA_PATH_RE = /^\/api\/media\/[A-Za-z0-9_-]+(?:\/(?:thumb|display))?$/
const RENEW_BEFORE_MS = 2 * 60 * 60_000

type MediaAccess = { userId: string, token: string, expiresAt: number }
type MediaAccessRuntime = { pending?: Promise<void>, timer?: ReturnType<typeof setTimeout>, started?: boolean }

export function useMediaUrl() {
  const nuxtApp = useNuxtApp() as ReturnType<typeof useNuxtApp> & { __mediaAccess?: MediaAccessRuntime }
  const runtime = (nuxtApp.__mediaAccess ??= {})
  const access = useState<MediaAccess | null>('media-access', () => null)
  const user = useSupabaseUser()
  const appApi = useAppApi()
  const origin = String(useRuntimeConfig().public.mobileApiOrigin || '').replace(/\/+$/, '')
  const currentUserId = () => {
    const value = user.value as { id?: string, sub?: string } | null
    return value?.id || value?.sub || null
  }
  const isFresh = (value: MediaAccess | null, userId: string | null) =>
    !!value && value.userId === userId && value.expiresAt - Date.now() > RENEW_BEFORE_MS

  const schedule = () => {
    clearTimeout(runtime.timer)
    const value = access.value
    if (value) runtime.timer = setTimeout(renew, Math.max(60_000, value.expiresAt - RENEW_BEFORE_MS - Date.now()))
  }

  function renew() {
    const userId = currentUserId()
    if (!userId) {
      access.value = null
      return
    }
    if (isFresh(access.value, userId)) return schedule()
    runtime.pending ??= appApi.fetchApi<{ token: string, expiresAt: number }>('/api/media/access')
      .then((issued) => {
        if (currentUserId() === userId) access.value = { userId, ...issued }
      })
      .catch(() => console.warn('[media] access_failed'))
      .finally(() => {
        runtime.pending = undefined
        schedule()
      })
  }

  if (import.meta.client && isCapacitorNativeRuntime() && !runtime.started) {
    runtime.started = true
    // Detached: the first caller's component must not own the app-wide renewal.
    effectScope(true).run(() => {
      watch(currentUserId, (userId, previous) => {
        if (userId !== previous) access.value = null
        renew()
      }, { immediate: true })
    })
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) renew()
    })
  }

  /** The URL to render for a media path: unchanged on the web and for anything that is not an API media path
   * (blob:, data:, absolute); signed on native, or undefined until the token is ready. */
  return (path: string | null | undefined): string | undefined => {
    if (!path) return undefined
    if (!isCapacitorNativeRuntime() || !MEDIA_PATH_RE.test(path)) return path
    const value = access.value
    if (!value || value.userId !== currentUserId() || value.expiresAt <= Date.now()) {
      renew()
      return undefined
    }
    return `${origin}${path}?access=${encodeURIComponent(value.token)}`
  }
}
