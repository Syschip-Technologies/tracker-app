import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

const DEFAULT_AUTH_REDIRECT = '/app'

export const sanitizeAuthRedirect = (
  value: unknown,
  fallback = DEFAULT_AUTH_REDIRECT
) => {
  const candidate = Array.isArray(value) ? value[0] : value
  if (typeof candidate !== 'string' || !candidate.startsWith('/') || candidate.startsWith('//')) {
    return fallback
  }

  try {
    const base = new URL('https://allmydays.local')
    const target = new URL(candidate, base)
    const isAppRoute = target.pathname === '/app' || target.pathname.startsWith('/app/')

    if (target.origin !== base.origin || !isAppRoute) {
      return fallback
    }

    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return fallback
  }
}

export const hasSupabaseAuthCookie = () => {
  const config = useRuntimeConfig()
  const prefix = config.public.supabase.cookiePrefix
  if (!prefix) {
    return false
  }

  const cookieHeader = import.meta.server
    ? useRequestHeaders(['cookie']).cookie ?? ''
    : document.cookie

  return cookieHeader.split(';').some((part) => {
    const name = part.trim().split('=', 1)[0]
    return name === prefix || name?.startsWith(`${prefix}.`)
  })
}

/** The Google sign-in popup (`/confirm?popup=1`, opened by login.vue) only exchanges the code, hands the
 * session to its opener and closes. Account side effects (claims refresh, consent sync, activity pings)
 * must not start there: the opener runs them, and closing the popup would abort them as "Failed to fetch". */
export const isOAuthPopupWindow = () => import.meta.client
  && window.location.pathname === '/confirm'
  && new URLSearchParams(window.location.search).get('popup') === '1'

/** Origin for links inside auth emails (sign-up confirmation, password reset). Emails open in a browser, so
 * native builds use the web origin: their own (capacitor://localhost, https://localhost) is not a link target. */
export const authEmailOrigin = (webOrigin: string) => isCapacitorNativeRuntime()
  ? webOrigin.replace(/\/+$/, '')
  : window.location.origin
