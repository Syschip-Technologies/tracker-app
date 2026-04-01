import * as Sentry from '@sentry/nuxt'

const shouldDropBreadcrumb = (breadcrumb: Sentry.Breadcrumb) => {
  const url = typeof breadcrumb?.data?.url === 'string' ? breadcrumb.data.url : ''
  return (
    (breadcrumb.category === 'fetch' || breadcrumb.category === 'xhr')
    && url.includes('/api/media/')
  )
}

const stripUrlQuery = (value?: string | null) => {
  if (!value) return value ?? undefined

  try {
    const url = new URL(value, window.location.origin)
    url.search = ''
    return url.toString()
  } catch {
    return value.split('?', 1)[0]
  }
}

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.public.sentry?.dsn || ''
const tracesSampleRate = runtimeConfig.public.sentry?.tracesSampleRate ?? 0
const tunnel = '/api/bridge/envelope'

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  tracesSampleRate,
  tunnel,
  sendDefaultPii: false,
  beforeBreadcrumb(breadcrumb) {
    if (shouldDropBreadcrumb(breadcrumb)) {
      return null
    }

    if (typeof breadcrumb?.data?.url === 'string') {
      breadcrumb.data.url = stripUrlQuery(breadcrumb.data.url)
    }

    return breadcrumb
  },
  beforeSend(event) {
    if (event.request?.url) {
      event.request.url = stripUrlQuery(event.request.url)
    }

    if (event.user) {
      delete event.user.email
      delete event.user.username
      delete event.user.ip_address
    }

    return event
  }
})
