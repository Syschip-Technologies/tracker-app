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
let accountUnavailableCleanup: Promise<void> | null = null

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

  const handleAccountUnavailable = async (error: unknown) => {
    if (!import.meta.client || !isDeletingResponse(error)) return
    accountUnavailableCleanup ||= (async () => {
      const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } } as any))
      const userId = data.user?.id
      if (userId) {
        const { purgeCurrentAccountClientData } = await import('~/utils/accountDeletionClient')
        await purgeCurrentAccountClientData(userId)
      }
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      window.location.replace('/login?accountDeleted=1')
    })()
    await accountUnavailableCleanup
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
    const fetcher = isCapacitorNativeRuntime() ? $fetch : requestFetch
    try {
      const result = await fetcher<T>(resolveUrl(path), requestOptions as any)
      if (import.meta.client) await assertCurrentAccountClientEpoch(epoch)
      return result
    } catch (error) {
      await handleAccountUnavailable(error)
      throw error
    }
  }

  const fetchApiRaw = async <T = unknown>(path: string, options: AppApiOptions = {}) => {
    const epoch = import.meta.client ? await accountClientEpoch() : 0
    const requestOptions = await withNativeAuth(options)
    if (isCapacitorNativeRuntime()) {
      try {
        const result = await $fetch.raw<T>(resolveUrl(path), requestOptions as any)
        await assertCurrentAccountClientEpoch(epoch)
        return result
      } catch (error) {
        await handleAccountUnavailable(error)
        throw error
      }
    }
    try {
      const result = await (requestFetch as typeof $fetch).raw<T>(resolveUrl(path), requestOptions as any)
      if (import.meta.client) await assertCurrentAccountClientEpoch(epoch)
      return result
    } catch (error) {
      await handleAccountUnavailable(error)
      throw error
    }
  }

  return {
    isNativeRuntime: isCapacitorNativeRuntime,
    fetchApi,
    fetchApiRaw
  }
}
