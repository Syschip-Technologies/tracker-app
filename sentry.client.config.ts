import * as Sentry from '@sentry/nuxt'
import { sanitizeSentryBreadcrumb, sanitizeSentryEvent } from './lib/observability/sentry-scrub'

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.public.sentry?.dsn || ''
const apiOrigin = runtimeConfig.public.appTarget === 'capacitor'
  ? String(runtimeConfig.public.mobileApiOrigin || '').replace(/\/+$/, '')
  : ''

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  release: runtimeConfig.public.sentry?.release || undefined,
  dist: runtimeConfig.public.sentry?.dist || undefined,
  tunnel: `${apiOrigin}/api/bridge/envelope`,
  sendDefaultPii: false,
  sendClientReports: false,
  // The bridge forwards error events only; session envelopes would each cost a rejected Worker request.
  integrations: defaults => defaults.filter(integration => integration.name !== 'BrowserSession'),
  enableLogs: false,
  tracesSampleRate: 0,
  profilesSampleRate: 0,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  beforeSendTransaction: () => null,
  beforeBreadcrumb: sanitizeSentryBreadcrumb,
  beforeSend: event => sanitizeSentryEvent(event) as typeof event | null
})
