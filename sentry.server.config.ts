import * as Sentry from '@sentry/nuxt'

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.sentry?.dsn || ''
const tracesSampleRate = runtimeConfig.sentry?.tracesSampleRate ?? 0

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  tracesSampleRate,
  sendDefaultPii: false,
  beforeSend(event) {
    if (event.user) {
      delete event.user.email
      delete event.user.username
      delete event.user.ip_address
    }

    if (event.request?.url) {
      event.request.url = event.request.url.split('?', 1)[0]
    }

    return event
  }
})
