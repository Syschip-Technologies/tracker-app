import { dsnToString, getEnvelopeEndpointWithUrlEncodedAuth, makeDsn, parseEnvelope } from '@sentry/core'

const tunnelLog = (message: string, details: Record<string, string | number | boolean | null | undefined> = {}) => {
  console.error('[sentry-tunnel]', message, details)
}

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const configuredDsn = runtimeConfig.sentry?.dsn || runtimeConfig.public.sentry?.dsn || ''

  if (!configuredDsn) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sentry DSN is not configured for this environment.'
    })
  }

  const configuredDsnComponents = makeDsn(configuredDsn)
  if (!configuredDsnComponents) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Configured Sentry DSN is invalid.'
    })
  }

  const rawBody = await readRawBody(event, false)
  const envelopeBytes = rawBody ? new Uint8Array(rawBody) : null

  if (!envelopeBytes?.byteLength) {
    tunnelLog('received empty envelope body')
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid Sentry envelope: empty body.'
    })
  }

  let envelopeHeader: { dsn?: string; event_id?: string } | undefined
  try {
    ;[envelopeHeader] = parseEnvelope(envelopeBytes) as [{ dsn?: string; event_id?: string }, unknown[]]
  } catch {
    tunnelLog('failed to parse incoming envelope', { bodyLength: envelopeBytes.byteLength })
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid Sentry envelope.'
    })
  }

  if (!envelopeHeader) {
    tunnelLog('incoming envelope missing header', { bodyLength: envelopeBytes.byteLength })
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid Sentry envelope: missing header.'
    })
  }

  if (!envelopeHeader.dsn) {
    tunnelLog('incoming envelope missing dsn', {
      bodyLength: envelopeBytes.byteLength,
      eventId: envelopeHeader.event_id || 'unknown'
    })
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid Sentry envelope: missing DSN.'
    })
  }

  const envelopeDsnComponents = makeDsn(envelopeHeader.dsn)
  if (!envelopeDsnComponents) {
    tunnelLog('incoming envelope dsn is invalid', {
      eventId: envelopeHeader.event_id || 'unknown'
    })
    throw createError({
      statusCode: 403,
      statusMessage: 'Sentry DSN is invalid.'
    })
  }

  if (dsnToString(envelopeDsnComponents) !== dsnToString(configuredDsnComponents)) {
    tunnelLog('incoming envelope dsn did not match configured dsn', {
      eventId: envelopeHeader.event_id || 'unknown',
      configuredProjectId: configuredDsnComponents.projectId,
      envelopeProjectId: envelopeDsnComponents.projectId,
      configuredHost: configuredDsnComponents.host,
      envelopeHost: envelopeDsnComponents.host
    })
    throw createError({
      statusCode: 403,
      statusMessage: 'Sentry DSN is not allowed for this tunnel.'
    })
  }

  const upstreamUrl = getEnvelopeEndpointWithUrlEncodedAuth(envelopeDsnComponents)
  const upstreamResponse = await fetch(upstreamUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-sentry-envelope'
    },
    body: envelopeBytes
  })

  const upstreamBody = await upstreamResponse.text().catch(() => '')

  if (!upstreamResponse.ok) {
    tunnelLog('upstream sentry rejected envelope', {
      eventId: envelopeHeader.event_id || 'unknown',
      projectId: envelopeDsnComponents.projectId,
      status: upstreamResponse.status,
      bodyPreview: upstreamBody.slice(0, 200)
    })
  }

  setResponseStatus(event, upstreamResponse.status, upstreamResponse.statusText)
  setResponseHeader(
    event,
    'content-type',
    upstreamResponse.headers.get('content-type') || 'text/plain; charset=utf-8'
  )

  return upstreamBody
})
