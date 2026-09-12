import * as Sentry from '@sentry/nuxt'
import { makeFetchTransport } from '@sentry/browser'
import type { BaseTransportOptions, Envelope, Transport, TransportMakeRequestResponse } from '@sentry/core'
import { stripLifeSetupRequestContent, stripSensitiveAccountRequestContent, stripSensitiveUrl, stripSentryUserPii } from './lib/observability/sentry-scrub'

const shouldDropBreadcrumb = (breadcrumb: Sentry.Breadcrumb) => {
  const url = typeof breadcrumb?.data?.url === 'string' ? breadcrumb.data.url : ''
  return (
    (breadcrumb.category === 'fetch' || breadcrumb.category === 'xhr')
    && (url.includes('/api/media/') || url.includes('/api/story/ingestions'))
  )
}

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.public.sentry?.dsn || ''
const tracesSampleRate = runtimeConfig.public.sentry?.tracesSampleRate ?? 0
const release = runtimeConfig.public.sentry?.release || undefined
const dist = runtimeConfig.public.sentry?.dist || undefined
const tunnel = '/api/bridge/envelope'

type TransportDebugEntry = {
  timestamp: string
  eventId: string
  stage: 'send' | 'response' | 'error'
  message: string
  statusCode?: number
}

const transportDebugStoreKey = '__SENTRY_TRANSPORT_LOGS__'

const readTransportStore = () => {
  const existing = (window as typeof window & { [transportDebugStoreKey]?: TransportDebugEntry[] })[transportDebugStoreKey]
  if (Array.isArray(existing)) {
    return existing
  }

  const next: TransportDebugEntry[] = []
  ;(window as typeof window & { [transportDebugStoreKey]?: TransportDebugEntry[] })[transportDebugStoreKey] = next
  return next
}

const recordTransportDebug = (entry: TransportDebugEntry) => {
  const store = readTransportStore()
  store.unshift(entry)
  store.splice(20)

  window.dispatchEvent(new CustomEvent('sentry-transport-debug', { detail: entry }))
}

const getEnvelopeEventId = (envelope: Envelope) => {
  const header = envelope[0] as { event_id?: string }
  return header.event_id || 'unknown'
}

const getEnvelopeItemType = (envelope: Envelope) => {
  const firstItem = envelope[1]?.[0]
  if (!Array.isArray(firstItem)) {
    return 'unknown'
  }

  return (firstItem[0] as { type?: string })?.type || 'unknown'
}

const makeDebugTransport = (options: BaseTransportOptions): Transport => {
  const transport = makeFetchTransport(options)

  return {
    send(envelope) {
      const header = envelope[0] as { dsn?: string }
      const eventId = getEnvelopeEventId(envelope)
      const itemType = getEnvelopeItemType(envelope)
      const dsnState = header.dsn
        ? 'present'
        : dsn
          ? 'injected'
          : 'missing'

      if (!header.dsn && dsn) {
        header.dsn = dsn
      }

      recordTransportDebug({
        timestamp: new Date().toISOString(),
        eventId,
        stage: 'send',
        message: `transport send eventId=${eventId} itemType=${itemType} dsn=${dsnState} url=${options.url}`
      })

      return Promise.resolve(transport.send(envelope))
        .then((response: TransportMakeRequestResponse) => {
          recordTransportDebug({
            timestamp: new Date().toISOString(),
            eventId,
            stage: 'response',
            message: `transport response eventId=${eventId} status=${response.statusCode ?? 'unknown'}`,
            statusCode: response.statusCode
          })
          return response
        })
        .catch((error: unknown) => {
          recordTransportDebug({
            timestamp: new Date().toISOString(),
            eventId,
            stage: 'error',
            message: `transport error eventId=${eventId} ${error instanceof Error ? error.message : String(error)}`
          })
          throw error
        })
    },
    flush(timeout?: number) {
      return transport.flush(timeout)
    }
  }
}

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  release,
  dist,
  tracesSampleRate,
  tunnel,
  transport: makeDebugTransport,
  sendDefaultPii: false,
  beforeBreadcrumb(breadcrumb) {
    if (shouldDropBreadcrumb(breadcrumb)) {
      return null
    }

    if (typeof breadcrumb?.data?.url === 'string') {
      breadcrumb.data.url = stripSensitiveUrl(breadcrumb.data.url)
    }

    return breadcrumb
  },
  beforeSend(event) {
    if (event.request?.url) {
      event.request.url = stripSensitiveUrl(event.request.url)
    }

    stripSentryUserPii(event.user as Record<string, unknown> | undefined)
    stripLifeSetupRequestContent(event.request as Record<string, unknown> | undefined)
    stripSensitiveAccountRequestContent(event.request as Record<string, unknown> | undefined)

    return event
  }
})
