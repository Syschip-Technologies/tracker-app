import * as Sentry from '@sentry/nuxt'
import { sanitizeSentryBreadcrumb, sanitizeSentryEvent } from './lib/observability/sentry-scrub'

const runtimeConfig = useRuntimeConfig()
const dsn = runtimeConfig.sentry?.dsn || ''

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: runtimeConfig.public.appEnv,
  release: runtimeConfig.sentry?.release || undefined,
  dist: runtimeConfig.sentry?.dist || undefined,
  sendDefaultPii: false,
  sendClientReports: false,
  enableLogs: false,
  tracesSampleRate: 0,
  profilesSampleRate: 0,
  beforeSendTransaction: () => null,
  beforeBreadcrumb: sanitizeSentryBreadcrumb,
  beforeSend: event => sanitizeSentryEvent(event) as typeof event | null
})
