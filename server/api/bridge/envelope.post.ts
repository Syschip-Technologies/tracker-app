import {
  createEnvelope,
  getEnvelopeEndpointWithUrlEncodedAuth,
  makeDsn,
  parseEnvelope,
  serializeEnvelope,
  type Envelope
} from '@sentry/core'
import { defineEventHandler, setResponseHeader, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody'
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit'
import { sanitizeSentryEvent } from '~~/lib/observability/sentry-scrub'

const MAX_ENVELOPE_BYTES = 256 * 1024

function fixedResponse(event: Parameters<typeof setResponseStatus>[0], status: number, message: string) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'referrer-policy', 'no-referrer')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  return message
}

export default defineEventHandler(async (event) => {
  if (!await enforceBurstRateLimit(event, 'sentry', undefined, { telemetry: true })) {
    return fixedResponse(event, 202, 'Accepted')
  }
  const runtimeConfig = useRuntimeConfig(event)
  const configuredDsn = runtimeConfig.sentry?.dsn || runtimeConfig.public.sentry?.dsn || ''
  const dsn = makeDsn(configuredDsn)
  if (!dsn) return fixedResponse(event, 503, 'Telemetry unavailable')

  let incoming: Envelope
  try {
    incoming = parseEnvelope(await readBoundedRequestBytes(event, MAX_ENVELOPE_BYTES, 'Envelope is too large'))
  } catch (error: any) {
    if (error?.statusCode === 413) throw error
    return fixedResponse(event, 400, 'Invalid envelope')
  }
  if (incoming[1].length !== 1 || incoming[1][0]?.[0]?.type !== 'event') {
    return fixedResponse(event, 400, 'Unsupported envelope')
  }
  const sanitized = sanitizeSentryEvent(incoming[1][0][1] as Record<string, unknown>)
  if (!sanitized) return fixedResponse(event, 400, 'Invalid event')
  const eventId = typeof sanitized.event_id === 'string' ? sanitized.event_id : undefined
  const outbound = createEnvelope<any>(
    { ...(eventId ? { event_id: eventId } : {}), dsn: configuredDsn },
    [[{ type: 'event' }, sanitized]]
  )

  let response: Response
  try {
    response = await fetch(getEnvelopeEndpointWithUrlEncodedAuth(dsn), {
      method: 'POST',
      headers: { 'content-type': 'application/x-sentry-envelope' },
      body: serializeEnvelope(outbound) as BodyInit,
      signal: AbortSignal.timeout(3_000)
    })
  } catch {
    return fixedResponse(event, 502, 'Telemetry delivery failed')
  }
  await response.body?.cancel().catch(() => undefined)
  return response.ok
    ? fixedResponse(event, 202, 'Accepted')
    : fixedResponse(event, 502, 'Telemetry delivery failed')
})
