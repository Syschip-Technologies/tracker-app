import { createEnvelope, dsnToString, getEnvelopeEndpointWithUrlEncodedAuth, makeDsn, parseEnvelope, serializeEnvelope } from '@sentry/core'

const tunnelLog = (message: string, details: Record<string, string | number | boolean | null | undefined> = {}) => {
  console.error('[sentry-tunnel]', message, details)
}

const sendTunnelError = (event: Parameters<typeof defineEventHandler>[0], statusCode: number, statusMessage: string) => {
  setResponseStatus(event, statusCode, statusMessage)
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return statusMessage
}

const encoder = new TextEncoder()

const toEnvelopeBytes = (rawBody: Awaited<ReturnType<typeof readRawBody>>): Uint8Array | null => {
  if (!rawBody) {
    return null
  }

  if (typeof rawBody === 'string') {
    return encoder.encode(rawBody)
  }

  if (rawBody instanceof ArrayBuffer) {
    return new Uint8Array(rawBody)
  }

  if (ArrayBuffer.isView(rawBody)) {
    return new Uint8Array(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength)
  }

  return null
}

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const configuredDsn = runtimeConfig.sentry?.dsn || runtimeConfig.public.sentry?.dsn || ''

  if (!configuredDsn) {
    tunnelLog('configured dsn missing for tunnel')
    return sendTunnelError(event, 503, 'Sentry DSN is not configured for this environment.')
  }

  const configuredDsnComponents = makeDsn(configuredDsn)
  if (!configuredDsnComponents) {
    tunnelLog('configured dsn is invalid for tunnel')
    return sendTunnelError(event, 503, 'Configured Sentry DSN is invalid.')
  }

  const rawBody = await readRawBody(event, false)
  const envelopeBytes = toEnvelopeBytes(rawBody)

  if (!envelopeBytes?.byteLength) {
    tunnelLog('received empty envelope body', {
      rawBodyType: rawBody ? typeof rawBody : 'nullish'
    })
    return sendTunnelError(event, 400, 'Invalid Sentry envelope: empty body.')
  }

  let parsedEnvelope: [{ dsn?: string; event_id?: string }, unknown[]] | undefined
  try {
    parsedEnvelope = parseEnvelope(envelopeBytes) as [{ dsn?: string; event_id?: string }, unknown[]]
  } catch {
    tunnelLog('failed to parse incoming envelope', { bodyLength: envelopeBytes.byteLength })
    return sendTunnelError(event, 400, 'Invalid Sentry envelope.')
  }

  const [incomingHeader, envelopeItems] = parsedEnvelope
  const envelopeHeader = { ...incomingHeader }

  if (!envelopeHeader) {
    tunnelLog('incoming envelope missing header', { bodyLength: envelopeBytes.byteLength })
    return sendTunnelError(event, 400, 'Invalid Sentry envelope: missing header.')
  }

  if (!envelopeHeader.dsn) {
    envelopeHeader.dsn = configuredDsn
    tunnelLog('incoming envelope missing dsn; using configured dsn fallback', {
      bodyLength: envelopeBytes.byteLength,
      eventId: envelopeHeader.event_id || 'unknown',
      configuredProjectId: configuredDsnComponents.projectId
    })
  }

  const envelopeDsnComponents = makeDsn(envelopeHeader.dsn)
  if (!envelopeDsnComponents) {
    tunnelLog('incoming envelope dsn is invalid', {
      eventId: envelopeHeader.event_id || 'unknown'
    })
    return sendTunnelError(event, 403, 'Sentry DSN is invalid.')
  }

  if (dsnToString(envelopeDsnComponents) !== dsnToString(configuredDsnComponents)) {
    tunnelLog('incoming envelope dsn did not match configured dsn', {
      eventId: envelopeHeader.event_id || 'unknown',
      configuredProjectId: configuredDsnComponents.projectId,
      envelopeProjectId: envelopeDsnComponents.projectId,
      configuredHost: configuredDsnComponents.host,
      envelopeHost: envelopeDsnComponents.host
    })
    return sendTunnelError(event, 403, 'Sentry DSN is not allowed for this tunnel.')
  }

  const upstreamUrl = getEnvelopeEndpointWithUrlEncodedAuth(envelopeDsnComponents)
  const normalizedEnvelope = createEnvelope(envelopeHeader, envelopeItems)
  const forwardedEnvelope = serializeEnvelope(normalizedEnvelope)
  const upstreamResponse = await fetch(upstreamUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-sentry-envelope'
    },
    body: forwardedEnvelope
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
