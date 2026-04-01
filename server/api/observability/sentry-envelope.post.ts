import { handleTunnelRequest } from '@sentry/core'

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const configuredDsn = runtimeConfig.sentry?.dsn || runtimeConfig.public.sentry?.dsn || ''

  if (!configuredDsn) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sentry DSN is not configured for this environment.'
    })
  }

  const request = event.web?.request ?? toWebRequest(event)
  const response = await handleTunnelRequest({
    request,
    allowedDsns: [configuredDsn]
  })

  if (!response.ok) {
    const bodyPreview = await response.clone().text().catch(() => '<unreadable body>')
    console.error(
      `[sentry-tunnel] upstream returned ${response.status} ${response.statusText}: ${bodyPreview.slice(0, 500)}`
    )
  }

  return response
})
