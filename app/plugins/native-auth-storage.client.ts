import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'
import { createNativeAuthStorage } from '~/utils/nativeAuthStorage'

export default defineNuxtPlugin({
  name: 'native-auth-storage',
  // The Supabase module initializes its client at enforce: pre (-20).
  order: -30,
  async setup() {
    if (!isCapacitorNativeRuntime()) return
    const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
    let local: Storage | null = null
    try { local = window.localStorage } catch { /* Cookies can still be migrated. */ }
    const config = useRuntimeConfig().public.supabase
    config.useSsrCookies = false
    // Runtime-config types are inferred from nuxt.config values; Supabase accepts these extra auth options.
    const auth = {
      ...config.clientOptions.auth,
      storageKey: config.cookiePrefix,
      storage: createNativeAuthStorage(SecureStorage, {
        local,
        cookies: () => document.cookie,
        expireCookie: value => { document.cookie = value }
      })
    }
    config.clientOptions.auth = auth
  }
})
