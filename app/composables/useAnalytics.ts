import type {
  AnalyticsEventName,
  AnalyticsProperties,
  AnalyticsUserProperties
} from '~~/lib/domain/analytics'
import {
  compactAnalyticsProperties,
  compactAnalyticsUserProperties
} from '~~/lib/domain/analytics'

type PostHogClient = {
  capture: (eventName: string, properties?: Record<string, unknown>) => void
  identify: (
    distinctId: string,
    userPropertiesToSet?: Record<string, unknown>,
    userPropertiesToSetOnce?: Record<string, unknown>
  ) => void
  reset: (resetDeviceId?: boolean) => void
  setPersonProperties: (
    userPropertiesToSet?: Record<string, unknown>,
    userPropertiesToSetOnce?: Record<string, unknown>
  ) => void
}

function getPostHogClient(): PostHogClient | null {
  if (import.meta.server) return null

  const nuxtApp = useNuxtApp()
  const resolveClient = nuxtApp.$posthog as undefined | (() => PostHogClient | undefined)
  return typeof resolveClient === 'function' ? (resolveClient() ?? null) : null
}

export function useAnalytics() {
  const runtimeConfig = useRuntimeConfig()
  const enabled = computed(() =>
    Boolean(runtimeConfig.public.analytics?.enabled)
  )

  const capture = (eventName: AnalyticsEventName, properties?: AnalyticsProperties | null) => {
    if (!enabled.value) return false

    const posthog = getPostHogClient()
    if (!posthog) return false

    posthog.capture(eventName, compactAnalyticsProperties(properties))
    return true
  }

  const identifyUser = (userId: string, properties?: AnalyticsUserProperties | null) => {
    if (!enabled.value || !userId) return false

    const posthog = getPostHogClient()
    if (!posthog) return false

    posthog.identify(userId, compactAnalyticsUserProperties(properties))
    return true
  }

  const resetAnalyticsUser = () => {
    const posthog = getPostHogClient()
    if (!posthog) return false

    posthog.reset()
    return true
  }

  const setUserProperties = (properties?: AnalyticsUserProperties | null) => {
    if (!enabled.value) return false

    const posthog = getPostHogClient()
    if (!posthog) return false

    posthog.setPersonProperties(compactAnalyticsUserProperties(properties))
    return true
  }

  return {
    capture,
    enabled,
    identifyUser,
    resetAnalyticsUser,
    setUserProperties
  }
}
