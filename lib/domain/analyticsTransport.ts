import {
  isAnalyticsEventName,
  isOpaqueAnalyticsId,
  sanitizeAnalyticsProperties,
  type AnalyticsPropertyPolicy
} from './analytics'

export function parseAnalyticsAllowlist(value: unknown) {
  return new Set(String(value || '').split(',').map(item => item.trim()).filter(item => /^[A-Za-z0-9_.:-]{1,96}$/.test(item)))
}

export function analyticsPolicyFromRuntime(config: any): AnalyticsPropertyPolicy {
  const analytics = config?.public?.analytics ?? config?.analytics ?? {}
  return {
    sources: parseAnalyticsAllowlist(analytics.sources),
    media: parseAnalyticsAllowlist(analytics.media),
    campaigns: parseAnalyticsAllowlist(analytics.campaigns),
    productIds: parseAnalyticsAllowlist(analytics.productIds),
    offeringIds: parseAnalyticsAllowlist(analytics.offeringIds)
  }
}

function protocolFields(payload: any, projectKey?: string): {
  uuid?: string
  properties: Record<string, string | boolean>
} {
  const uuid = isOpaqueAnalyticsId(payload?.uuid) ? payload.uuid : undefined
  const token = projectKey && payload?.properties?.token === projectKey ? projectKey : undefined
  const deviceId = isOpaqueAnalyticsId(payload?.properties?.$device_id)
    ? payload.properties.$device_id
    : undefined
  return {
    ...(uuid ? { uuid } : {}),
    properties: {
      ...(token ? { token } : {}),
      ...(deviceId ? { $device_id: deviceId } : {}),
      ...(typeof payload?.properties?.$process_person_profile === 'boolean'
        ? { $process_person_profile: payload.properties.$process_person_profile } : {})
    }
  }
}

function isPostHogInsertId(value: unknown) {
  return isOpaqueAnalyticsId(value)
    || (typeof value === 'string' && /^[a-z0-9]{16}$/.test(value))
}

export function sanitizePostHogCapture(
  payload: any,
  policy: AnalyticsPropertyPolicy = {},
  projectKey?: string
) {
  if (!payload || typeof payload !== 'object') return null
  const protocol = protocolFields(payload, projectKey)
  if (payload.event === '$identify') {
    const distinctId = isOpaqueAnalyticsId(payload.properties?.distinct_id)
      ? payload.properties.distinct_id
      : undefined
    const anonymousId = isOpaqueAnalyticsId(payload.properties?.$anon_distinct_id)
      ? payload.properties.$anon_distinct_id
      : undefined
    if (!distinctId) return null
    return {
      ...(protocol.uuid ? { uuid: protocol.uuid } : {}),
      event: '$identify',
      properties: {
        ...protocol.properties,
        distinct_id: distinctId,
        ...(anonymousId ? { $anon_distinct_id: anonymousId } : {})
      }
    }
  }
  if (!isAnalyticsEventName(payload.event)) return null
  const distinctId = isOpaqueAnalyticsId(payload.properties?.distinct_id)
    ? payload.properties.distinct_id
    : undefined
  if (!distinctId) return null
  const insertId = isPostHogInsertId(payload.properties?.$insert_id)
    ? payload.properties.$insert_id
    : undefined
  return {
    ...(protocol.uuid ? { uuid: protocol.uuid } : {}),
    event: payload.event,
    properties: {
      ...protocol.properties,
      ...(distinctId ? { distinct_id: distinctId } : {}),
      ...(insertId ? { $insert_id: insertId } : {}),
      ...sanitizeAnalyticsProperties(payload.event, payload.properties, policy)
    },
    ...(typeof payload.timestamp === 'string' && !Number.isNaN(Date.parse(payload.timestamp))
      ? { timestamp: new Date(payload.timestamp).toISOString() }
      : {})
  }
}
