import { sentryCloudflareNitroPlugin } from '@sentry/nuxt/module/plugins'
import { sanitizeSentryBreadcrumb, sanitizeSentryEvent } from '~~/lib/observability/sentry-scrub'

type SentryEventLike = { exception?: { values?: Array<{ type?: string }> } }

// Server errors on Workers. The cloudflare-module entry never loads a
// `sentry.server.config.ts`, so the SDK starts here (Sentry's Nuxt-on-Cloudflare
// setup) with the client's privacy settings: errors only, scrubbed by allowlist.
export default defineNitroPlugin(sentryCloudflareNitroPlugin(() => {
  const runtimeConfig = useRuntimeConfig()
  const dsn = runtimeConfig.sentry?.dsn || ''
  return {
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
    // Validation failures answer 400 (server/error.ts) but reach Nitro's error hook as 500s.
    beforeSend: (event) => (event as SentryEventLike).exception?.values?.some(value => value.type === 'ZodError')
      ? null
      : sanitizeSentryEvent(event) as typeof event | null
  }
}))
