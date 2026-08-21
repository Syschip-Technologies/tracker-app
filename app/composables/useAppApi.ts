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
    const requestOptions = await withNativeAuth(options)
    const fetcher = isCapacitorNativeRuntime() ? $fetch : requestFetch
    return await fetcher<T>(resolveUrl(path), requestOptions as any)
  }

  const fetchApiRaw = async <T = unknown>(path: string, options: AppApiOptions = {}) => {
    const requestOptions = await withNativeAuth(options)
    if (isCapacitorNativeRuntime()) {
      return await $fetch.raw<T>(resolveUrl(path), requestOptions as any)
    }

    return await (requestFetch as typeof $fetch).raw<T>(resolveUrl(path), requestOptions as any)
  }

  return {
    isNativeRuntime: isCapacitorNativeRuntime,
    fetchApi,
    fetchApiRaw
  }
}
