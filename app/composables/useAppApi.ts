import {
  AccountClientOperationInvalidatedError,
  accountClientOperationIsCurrent,
  currentAccountClientEpoch,
  isAuthoritativeMissingAccountError,
  purgeCurrentAccountClientData
} from '~/utils/accountDeletionClient'
import { announceAccessArchived } from '~/utils/accessArchived'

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
  const nuxtState = useNuxtApp().payload.state as Record<string, unknown>
  // Client clock of the last successful write through this layer. Derived views (the Home payload) treat anything
  // fetched before it as stale, so a change made on one page is never hidden by another page's cache.
  const lastWriteAt = useState<number>('api.lastWriteAt', () => 0)
  const noteWrite = (options: AppApiOptions) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    if (import.meta.client && method !== 'GET' && method !== 'HEAD') lastWriteAt.value = Date.now()
  }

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

    const origin = nativeApiOrigin(config.public.mobileApiOrigin)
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

  const fetchApi = async <T = unknown>(path: string, options: AppApiOptions = {}): Promise<T> => {
    const account = import.meta.client ? requestAccount() : null
    const context = import.meta.client ? requestContext() : null
    const requestOptions = withClientAuth(options, account?.accessToken ?? null)
    const fetcher = isCapacitorNativeRuntime() ? $fetch : requestFetch
    try {
      if (context) assertRequestContext(context)
      const result = await fetcher<T>(resolveUrl(path), requestOptions as any)
      if (context) assertRequestContext(context)
      noteWrite(options)
      return result as T
    } catch (error) {
      if (!(error instanceof AccountClientOperationInvalidatedError)) {
        await handleAccountUnavailable(error, account)
        announceAccessArchived(error)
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
        noteWrite(options)
        return result
      } catch (error) {
        if (!(error instanceof AccountClientOperationInvalidatedError)) {
          await handleAccountUnavailable(error, account)
          announceAccessArchived(error)
        }
        throw error
      }
    }
    try {
      if (context) assertRequestContext(context)
      const result = await (requestFetch as typeof $fetch).raw<T>(resolveUrl(path), requestOptions as any)
      if (context) assertRequestContext(context)
      noteWrite(options)
      return result
    } catch (error) {
      if (!(error instanceof AccountClientOperationInvalidatedError)) {
        await handleAccountUnavailable(error, account)
        announceAccessArchived(error)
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
