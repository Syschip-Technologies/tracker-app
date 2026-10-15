import {
  AccountClientOperationInvalidatedError,
  accountClientOperationIsCurrent,
  currentAccountClientEpoch,
  isAuthoritativeMissingAccountError,
  purgeCurrentAccountClientData
} from '~/utils/accountDeletionClient'
import { containsMediaPath, rewriteMediaPaths } from '~/utils/mediaAccessUrls'

type AppApiOptions = {
  method?: string
  query?: Record<string, unknown>
  body?: unknown
  headers?: HeadersInit
  credentials?: RequestCredentials
  signal?: AbortSignal
  responseType?: 'json' | 'blob' | 'text' | 'arrayBuffer'
  retry?: number | false
}

const API_PATH_RE = /^\/api(\/|$)/
let accountUnavailableCleanup: { userId: string, promise: Promise<void> } | null = null

type RequestAccount = { userId: string, accessToken: string | null } | null
type MediaAccess = { userId: string, token: string, expiresAt: number }

// A rewritten media URL must outlive the screen showing it, so renew the token well before it expires.
const MEDIA_ACCESS_MIN_REMAINING_MS = 2 * 60 * 60_000

const isDeletingResponse = (error: any) => (
  Number(error?.statusCode ?? error?.response?.status) === 410
  && (error?.data?.data?.code === 'account_deleting' || error?.data?.code === 'account_deleting')
)

const apiErrorStatus = (error: any) => Number(error?.statusCode ?? error?.response?.status ?? 0)

function normalizeApiPath(path: string) {
  return path.startsWith('/') ? path : `/${path}`
}

function mergeHeaders(base: HeadersInit | undefined, token: string | null) {
  const headers = new Headers(base)
  if (token && !headers.has('authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  return headers
}

export function useAppApi() {
  const requestFetch = useRequestFetch()
  const config = useRuntimeConfig()
  const supabase = useSupabaseClient()
  const session = useSupabaseSession()
  const user = useSupabaseUser()
  const { resetAnalyticsUser } = useAnalytics()
  const nuxtApp = useNuxtApp() as ReturnType<typeof useNuxtApp> & { __mediaAccessPending?: { userId: string, promise: Promise<MediaAccess> } }
  const nuxtState = nuxtApp.payload.state as Record<string, unknown>
  const mediaAccess = useState<MediaAccess | null>('app-api:media-access', () => null)

  const requestAccount = (): RequestAccount => {
    const currentSession = session.value as { access_token?: string, user?: { id?: string } } | null
    const currentUser = user.value as { id?: string, sub?: string } | null
    const userId = currentSession?.user?.id || currentUser?.id || currentUser?.sub
    return userId ? { userId, accessToken: currentSession?.access_token ?? null } : null
  }

  const currentUserId = () => requestAccount()?.userId ?? null
  const requestContext = () => ({
    expectedEpoch: currentAccountClientEpoch(),
    expectedUserId: currentUserId()
  })
  const assertRequestContext = (context: ReturnType<typeof requestContext>) => {
    if (!accountClientOperationIsCurrent({ ...context, currentUserId: currentUserId() })) {
      throw new AccountClientOperationInvalidatedError()
    }
  }

  const purgeUnavailableAccount = async (account: NonNullable<RequestAccount>) => {
    const currentAccount = requestAccount()
    if (currentAccount && currentAccount.userId !== account.userId) return
    if (accountUnavailableCleanup?.userId === account.userId) {
      await accountUnavailableCleanup.promise
      return
    }
    const promise = (async () => {
      const isNotAnotherAccount = () => !currentUserId() || currentUserId() === account.userId
      const cleaned = await purgeCurrentAccountClientData(account.userId, {
        nuxtState,
        isAccountCurrent: isNotAnotherAccount
      })
      if (!cleaned || !isNotAnotherAccount()) return
      const accountAfterCleanup = requestAccount()
      if (accountAfterCleanup && accountAfterCleanup.userId !== account.userId) return
      resetAnalyticsUser()
      if (accountAfterCleanup?.userId === account.userId) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      }
      if (currentUserId() && currentUserId() !== account.userId) return
      window.location.replace('/login?accountDeleted=1')
    })()
    accountUnavailableCleanup = { userId: account.userId, promise }
    try {
      await promise
    } finally {
      if (accountUnavailableCleanup?.promise === promise) accountUnavailableCleanup = null
    }
  }

  const handleAccountUnavailable = async (error: unknown, account: RequestAccount) => {
    if (!import.meta.client || !account) return
    if (isDeletingResponse(error)) {
      await purgeUnavailableAccount(account)
      return
    }
    if (apiErrorStatus(error) !== 401 || !account.accessToken) return
    const validation = await supabase.auth.getUser(account.accessToken)
      .catch((reason) => ({ data: { user: null }, error: reason } as any))
    if (currentUserId() !== account.userId) return
    if (validation.data.user || !validation.error) return
    if (isAuthoritativeMissingAccountError(validation.error)) {
      await purgeUnavailableAccount(account)
    }
  }

  const resolveUrl = (path: string) => {
    const normalizedPath = normalizeApiPath(path)
    if (!API_PATH_RE.test(normalizedPath)) {
      throw new Error(`App API paths must start with /api: ${path}`)
    }

    if (!isCapacitorNativeRuntime()) {
      return normalizedPath
    }

    const origin = String(config.public.mobileApiOrigin || '').replace(/\/+$/, '')
    if (!origin) {
      throw new Error('Missing mobile API origin. Set NUXT_PUBLIC_MOBILE_API_ORIGIN for Capacitor builds.')
    }
    return `${origin}${normalizedPath}`
  }

  const withClientAuth = (options: AppApiOptions = {}, accessToken: string | null) => {
    return {
      ...options,
      headers: mergeHeaders(options.headers, accessToken)
    }
  }

  const ensureMediaAccess = async (account: NonNullable<RequestAccount>) => {
    const current = mediaAccess.value
    if (current?.userId === account.userId && current.expiresAt - Date.now() > MEDIA_ACCESS_MIN_REMAINING_MS) return current
    if (nuxtApp.__mediaAccessPending?.userId !== account.userId) {
      const promise = $fetch<{ token: string, expiresAt: number }>(resolveUrl('/api/media/access'), withClientAuth({}, account.accessToken) as any)
        .then(access => (mediaAccess.value = { userId: account.userId, ...access }))
        .finally(() => {
          if (nuxtApp.__mediaAccessPending?.promise === promise) nuxtApp.__mediaAccessPending = undefined
        })
      nuxtApp.__mediaAccessPending = { userId: account.userId, promise }
    }
    return await nuxtApp.__mediaAccessPending!.promise
  }

  // Native only: media paths in payloads become API-origin URLs carrying the signed media token.
  const withNativeMediaAccess = async <T>(result: T, account: RequestAccount): Promise<T> => {
    if (!account || !containsMediaPath(result)) return result
    try {
      const access = await ensureMediaAccess(account)
      return rewriteMediaPaths(result, String(config.public.mobileApiOrigin || '').replace(/\/+$/, ''), access.token)
    } catch {
      console.warn('[useAppApi] media_access_failed')
      return result
    }
  }

  const fetchApi = async <T = unknown>(path: string, options: AppApiOptions = {}): Promise<T> => {
    const account = import.meta.client ? requestAccount() : null
    const context = import.meta.client ? requestContext() : null
    const requestOptions = withClientAuth(options, account?.accessToken ?? null)
    const fetcher = isCapacitorNativeRuntime() ? $fetch : requestFetch
    try {
      if (context) assertRequestContext(context)
      const result = await fetcher<T>(resolveUrl(path), requestOptions as any)
      if (context) assertRequestContext(context)
      if (!isCapacitorNativeRuntime()) return result as T
      const withMedia = await withNativeMediaAccess(result, account)
      if (context) assertRequestContext(context)
      return withMedia as T
    } catch (error) {
      if (!(error instanceof AccountClientOperationInvalidatedError)) {
        await handleAccountUnavailable(error, account)
      }
      throw error
    }
  }

  const fetchApiRaw = async <T = unknown>(path: string, options: AppApiOptions = {}) => {
    const account = import.meta.client ? requestAccount() : null
    const context = import.meta.client ? requestContext() : null
    const requestOptions = withClientAuth(options, account?.accessToken ?? null)
    if (isCapacitorNativeRuntime()) {
      try {
        if (context) assertRequestContext(context)
        const result = await $fetch.raw<T>(resolveUrl(path), requestOptions as any)
        if (context) assertRequestContext(context)
        return result
      } catch (error) {
        if (!(error instanceof AccountClientOperationInvalidatedError)) {
          await handleAccountUnavailable(error, account)
        }
        throw error
      }
    }
    try {
      if (context) assertRequestContext(context)
      const result = await (requestFetch as typeof $fetch).raw<T>(resolveUrl(path), requestOptions as any)
      if (context) assertRequestContext(context)
      return result
    } catch (error) {
      if (!(error instanceof AccountClientOperationInvalidatedError)) {
        await handleAccountUnavailable(error, account)
      }
      throw error
    }
  }

  return {
    isNativeRuntime: isCapacitorNativeRuntime,
    fetchApi,
    fetchApiRaw
  }
}
