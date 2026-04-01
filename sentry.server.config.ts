import * as Sentry from '@sentry/nuxt'
import { stripSentryUserPii, stripUrlQuery } from './lib/observability/sentry-scrub'

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.sentry?.dsn || ''
const tracesSampleRate = runtimeConfig.sentry?.tracesSampleRate ?? 0
const release = runtimeConfig.sentry?.release || undefined
const dist = runtimeConfig.sentry?.dist || undefined

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  release,
  dist,
  tracesSampleRate,
  sendDefaultPii: false,
  beforeSend(event) {
    stripSentryUserPii(event.user as Record<string, unknown> | undefined)

    if (event.request?.url) {
      event.request.url = stripUrlQuery(event.request.url)
    }

    return event
  }
})
