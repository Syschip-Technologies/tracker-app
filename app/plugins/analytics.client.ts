import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'
import { createAnalyticsClientControl } from '~~/app/utils/analyticsClientControl'

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const policy = analyticsPolicyFromRuntime(config)
  const globallyEnabled = Boolean(config.public.analytics?.enabled && config.public.posthog?.publicKey)
  const control = createAnalyticsClientControl({
    globallyEnabled,
    publicKey: config.public.posthog.publicKey || '',
    host: config.public.posthog.host,
    policy,
    storage: {
      get length() { try { return localStorage.length } catch { return 0 } },
      key: (index) => { try { return localStorage.key(index) } catch { return null } },
      removeItem: (key) => { try { localStorage.removeItem(key) } catch { /* unavailable storage */ } }
    }
  })

  return {
    provide: {
      posthog: control.client,
      analyticsControl: control
    }
  }
})
