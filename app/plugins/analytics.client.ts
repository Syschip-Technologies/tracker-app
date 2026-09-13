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
    storage: localStorage
  })

  return {
    provide: {
      posthog: control.client,
      analyticsControl: control
    }
  }
})
