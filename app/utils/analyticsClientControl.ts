import type { PostHog } from 'posthog-js'
import type { AnalyticsPropertyPolicy } from '~~/lib/domain/analytics'
import { sanitizePostHogCapture } from '~~/lib/domain/analyticsTransport'

type AnalyticsPostHog = Pick<PostHog, 'identify' | 'opt_in_capturing' | 'opt_out_capturing' | 'reset' | 'set_config'> & {
  _requestQueue?: { _queue?: unknown[]; _clearFlushTimeout?: () => void }
  _retryQueue?: { _queue?: unknown[]; _poller?: ReturnType<typeof setTimeout> }
}

type PostHogModule = { default: { init: (key: string, options: Record<string, unknown>) => AnalyticsPostHog } }

function clearPostHogQueues(instance: AnalyticsPostHog | null) {
  if (instance?._requestQueue?._queue) instance._requestQueue._queue = []
  instance?._requestQueue?._clearFlushTimeout?.()
  if (instance?._retryQueue?._queue) instance._retryQueue._queue = []
  if (instance?._retryQueue?._poller) clearTimeout(instance._retryQueue._poller)
}

function clearPostHogPersistence(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>) {
  try {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index)
      if (key?.startsWith('ph_') && key.endsWith('_posthog')) storage.removeItem(key)
    }
  } catch { /* browser storage can be unavailable; SDK capture is still suspended below */ }
}

export function createAnalyticsClientControl(input: {
  globallyEnabled: boolean
  publicKey: string
  host?: string
  policy: AnalyticsPropertyPolicy
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'>
  loadPostHog?: () => Promise<PostHogModule>
}) {
  let client: AnalyticsPostHog | null = null
  let generation = 0
  const loadPostHog = input.loadPostHog ?? (() => import('posthog-js') as unknown as Promise<PostHogModule>)

  const suspend = () => {
    generation += 1
    try { clearPostHogQueues(client) } catch { /* continue every fail-closed cleanup step */ }
    try { client?.opt_out_capturing() } catch { /* continue cleanup */ }
    try { client?.reset(true) } catch { /* continue cleanup */ }
    try { client?.set_config({ disable_persistence: true, request_batching: false }) } catch { /* continue cleanup */ }
    try { clearPostHogQueues(client) } catch { /* persistence cleanup still follows */ }
    clearPostHogPersistence(input.storage)
  }

  const activate = async (userId?: string | null) => {
    if (!input.globallyEnabled) return null
    const expected = ++generation
    if (!client) {
      const module = await loadPostHog()
      if (expected !== generation) return null
      client = module.default.init(input.publicKey, {
        api_host: input.host,
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_performance: false,
        capture_heatmaps: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        enable_recording_console_log: false,
        logs: { captureConsoleLogs: false },
        disable_session_recording: true,
        disable_surveys: true,
        disable_surveys_automatic_display: true,
        disable_web_experiments: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        opt_in_site_apps: false,
        save_referrer: false,
        save_campaign_params: false,
        cross_subdomain_cookie: false,
        person_profiles: 'never',
        request_batching: false,
        persistence: 'localStorage',
        before_send: (event: unknown) => sanitizePostHogCapture(event, input.policy, input.publicKey)
      })
    }
    if (expected !== generation || !client) return null
    client.set_config({ disable_persistence: false, request_batching: false })
    client.opt_in_capturing({ captureEventName: false })
    if (userId) client.identify(userId)
    return client
  }

  return { activate, suspend, generation: () => generation, client: () => client ?? undefined }
}
