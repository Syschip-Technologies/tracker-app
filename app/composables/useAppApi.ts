type AppApiOptions = {
  method?: string
  query?: Record<string, unknown>
  body?: unknown
  headers?: HeadersInit
  credentials?: RequestCredentials
  signal?: AbortSignal
  responseType?: 'json' | 'blob' | 'text' | 'arrayBuffer'
}

const API_PATH_RE = /^\/api(\/|$)/
let accountUnavailableCleanup: { userId: string, promise: Promise<void> } | null = null

type RequestAccount = { userId: string, accessToken: string | null } | null

async function accountClientEpoch() {
  return await import('~/utils/accountDeletionClient').then(module => module.currentAccountClientEpoch())
}

const assertCurrentAccountClientEpoch = async (expected: number) => {
  if (await accountClientEpoch() !== expected) throw new Error('Account request was invalidated')
}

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

  const requestAccount = (): RequestAccount => {
    const currentSession = session.value as { access_token?: string, user?: { id?: string } } | null
    const currentUser = user.value as { id?: string, sub?: string } | null
    const userId = currentSession?.user?.id || currentUser?.id || currentUser?.sub
    return userId ? { userId, accessToken: currentSession?.access_token ?? null } : null
  }

  const purgeUnavailableAccount = async (account: NonNullable<RequestAccount>) => {
    const currentAccount = requestAccount()
    if (currentAccount && currentAccount.userId !== account.userId) return
    if (accountUnavailableCleanup?.userId === account.userId) {
      await accountUnavailableCleanup.promise
      return
    }
    const promise = (async () => {
      const { purgeCurrentAccountClientData } = await import('~/utils/accountDeletionClient')
      await purgeCurrentAccountClientData(account.userId)
      const accountAfterCleanup = requestAccount()
      if (accountAfterCleanup && accountAfterCleanup.userId !== account.userId) return
      resetAnalyticsUser()
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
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
      .catch(() => ({ data: { user: null }, error: null } as any))
    if (validation.data.user || !validation.error) return
    const { isAuthoritativeMissingAccountError } = await import('~/utils/accountDeletionClient')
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

  const withNativeAuth = async (options: AppApiOptions = {}) => {
    if (!isCapacitorNativeRuntime()) {
      return options
    }

    const { data } = await supabase.auth.getSession()
    return {
      ...options,
      headers: mergeHeaders(options.headers, data.session?.access_token ?? null)
    }
  }

  const fetchApi = async <T = unknown>(path: string, options: AppApiOptions = {}) => {
    const epoch = import.meta.client ? await accountClientEpoch() : 0
    const requestOptions = await withNativeAuth(options)
    const account = import.meta.client ? requestAccount() : null
    const fetcher = isCapacitorNativeRuntime() ? $fetch : requestFetch
    try {
      const result = await fetcher<T>(resolveUrl(path), requestOptions as any)
      if (import.meta.client) await assertCurrentAccountClientEpoch(epoch)
      return result
    } catch (error) {
      await handleAccountUnavailable(error, account)
      throw error
    }
  }

  const fetchApiRaw = async <T = unknown>(path: string, options: AppApiOptions = {}) => {
    const epoch = import.meta.client ? await accountClientEpoch() : 0
    const requestOptions = await withNativeAuth(options)
    const account = import.meta.client ? requestAccount() : null
    if (isCapacitorNativeRuntime()) {
      try {
        const result = await $fetch.raw<T>(resolveUrl(path), requestOptions as any)
        await assertCurrentAccountClientEpoch(epoch)
        return result
      } catch (error) {
        await handleAccountUnavailable(error, account)
        throw error
      }
    }
    try {
      const result = await (requestFetch as typeof $fetch).raw<T>(resolveUrl(path), requestOptions as any)
      if (import.meta.client) await assertCurrentAccountClientEpoch(epoch)
      return result
    } catch (error) {
      await handleAccountUnavailable(error, account)
      throw error
    }
  }

  return {
    isNativeRuntime: isCapacitorNativeRuntime,
    fetchApi,
    fetchApiRaw
  }
}
