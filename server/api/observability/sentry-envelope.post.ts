type ParsedSentryDsn = {
  host: string
  projectId: string
  publicKey: string
}

const parseDsn = (dsn: string): ParsedSentryDsn | null => {
  try {
    const url = new URL(dsn)
    const projectId = url.pathname.replace(/^\//, '')

    if (!url.host || !projectId || !url.username) {
      return null
    }

    return {
      host: url.host,
      projectId,
      publicKey: url.username
    }
  } catch {
    return null
  }
}

const buildUpstreamUrl = (parsedDsn: ParsedSentryDsn) => {
  const upstream = new URL(`https://${parsedDsn.host}/api/${parsedDsn.projectId}/envelope/`)
  upstream.searchParams.set('sentry_version', '7')
  upstream.searchParams.set('sentry_key', parsedDsn.publicKey)
  return upstream.toString()
}

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const dsn = runtimeConfig.sentry?.dsn || runtimeConfig.public.sentry?.dsn || ''
  const parsedDsn = parseDsn(dsn)

  if (!parsedDsn) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sentry DSN is not configured for this environment.'
    })
  }

  const rawBody = await readRawBody(event, false)

  if (!rawBody) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing Sentry envelope payload.'
    })
  }

  const upstreamUrl = buildUpstreamUrl(parsedDsn)
  const contentType = getRequestHeader(event, 'content-type') || 'application/x-sentry-envelope'
  const userAgent = getRequestHeader(event, 'user-agent') || 'tracker-app-sentry-tunnel'

  const response = await fetch(upstreamUrl, {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'user-agent': userAgent,
      'x-forwarded-for': getRequestIP(event, { xForwardedFor: true }) || ''
    },
    body: rawBody
  })

  setResponseStatus(event, response.status, response.statusText)

  const responseContentType = response.headers.get('content-type')
  if (responseContentType) {
    setResponseHeader(event, 'content-type', responseContentType)
  }

  const retryAfter = response.headers.get('retry-after')
  if (retryAfter) {
    setResponseHeader(event, 'retry-after', retryAfter)
  }

  const sentryRateLimits = response.headers.get('x-sentry-rate-limits')
  if (sentryRateLimits) {
    setResponseHeader(event, 'x-sentry-rate-limits', sentryRateLimits)
  }

  return response.text()
})
