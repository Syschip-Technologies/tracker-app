import type { AnalyticsEventName, AnalyticsProperties, AnalyticsUserProperties } from '~~/lib/domain/analytics'
import { isAnalyticsEventName, isOpaqueAnalyticsId, sanitizeAnalyticsProperties } from '~~/lib/domain/analytics'
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'

type PostHogClient = { capture: (eventName: string, properties?: Record<string, unknown>) => void }

function getPostHogClient(): PostHogClient | null {
  if (import.meta.server) return null
  const resolveClient = useNuxtApp().$posthog as undefined | (() => PostHogClient | undefined)
  return typeof resolveClient === 'function' ? (resolveClient() ?? null) : null
}

export function useAnalytics() {
  const runtimeConfig = useRuntimeConfig()
  const consent = useAnalyticsConsent()
  const enabled = computed(() => Boolean(runtimeConfig.public.analytics?.enabled && consent.enabled.value))
  const policy = analyticsPolicyFromRuntime(runtimeConfig)

  const capture = (eventName: AnalyticsEventName, properties?: AnalyticsProperties | null) => {
    if (!enabled.value || !isAnalyticsEventName(eventName)) return false
    const posthog = getPostHogClient()
    if (!posthog) return false
    try {
      posthog.capture(eventName, sanitizeAnalyticsProperties(eventName, properties, policy))
      return true
    } catch { return false }
  }
  const identifyUser = (userId: string, _properties?: AnalyticsUserProperties | null) => {
    if (!enabled.value || !isOpaqueAnalyticsId(userId) || consent.ownerId.value !== userId) return false
    void (useNuxtApp() as any).$analyticsControl?.activate(userId).catch(() => undefined)
    return true
  }
  const resetAnalyticsUser = () => {
    ;(useNuxtApp() as any).$analyticsControl?.suspend()
    return true
  }
  const setUserProperties = (_properties?: AnalyticsUserProperties | null) => false
  return { capture, enabled, identifyUser, resetAnalyticsUser, setUserProperties }
}
