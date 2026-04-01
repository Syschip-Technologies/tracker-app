import * as Sentry from '@sentry/nuxt'

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const appEnv = runtimeConfig.public.appEnv || 'unknown'

  if (appEnv === 'production') {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not found.'
    })
  }

  const marker = `${new Date().toISOString()}-${crypto.randomUUID().slice(0, 8)}`
  const error = new Error(`Nuxt Backend Smoke Test ${marker}`)

  const eventId = Sentry.withScope((scope) => {
    scope.setLevel('error')
    scope.setTag('smoke_test', 'sentry-example-page')
    scope.setTag('smoke_kind', 'backend')
    scope.setTag('smoke_env', appEnv)
    scope.setTag('smoke_marker', marker)
    scope.setExtra('route', getRequestURL(event).pathname)
    scope.setExtra('triggered_at', marker)
    scope.setFingerprint(['sentry-smoke-test', 'backend', marker])
    return Sentry.captureException(error)
  })

  const flushed = await Sentry.getClient()?.flush(2_000)

  return {
    ok: true,
    eventId,
    marker,
    flushed: Boolean(flushed),
    environment: appEnv
  }
})
