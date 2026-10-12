import { createError, getHeader, setResponseHeader, type H3Event } from 'h3'
import { useRuntimeConfig } from '#imports'

type RateLimitBinding = { limit(input: { key: string }): Promise<{ success: boolean }> }

export type BurstRateLimitPolicy =
  | 'public'
  | 'ai'
  | 'account'
  | 'upload'
  | 'qr-invalid'
  | 'sentry'
  | 'search'

const BINDING_BY_POLICY: Record<BurstRateLimitPolicy, string> = {
  public: 'RATE_LIMIT_PUBLIC',
  ai: 'RATE_LIMIT_AI',
  account: 'RATE_LIMIT_ACCOUNT',
  upload: 'RATE_LIMIT_UPLOAD',
  'qr-invalid': 'RATE_LIMIT_QR_INVALID',
  sentry: 'RATE_LIMIT_SENTRY',
  search: 'RATE_LIMIT_SEARCH'
}

let testBindings: Record<string, RateLimitBinding> | null = null

export function setBurstRateLimitTestBindings(bindings: Record<string, RateLimitBinding> | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Rate-limit test bindings are test-only')
  testBindings = bindings
}

function platformEnv(event: H3Event) {
  return testBindings
    ?? (event.context as any)?._platform?.cloudflare?.env
    ?? (event.context as any)?.cloudflare?.env
    ?? (globalThis as any).__env__
    ?? null
}

function isHostedEnvironment(event: H3Event) {
  const appEnv = String(useRuntimeConfig(event).public.appEnv || '')
  return appEnv === 'production' || appEnv === 'preview'
}

async function opaqueKey(value: string) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Buffer.from(digest).toString('base64url')
}

export function trustedClientIp(event: H3Event) {
  const value = String(getHeader(event, 'cf-connecting-ip') || '').trim()
  return value && value.length <= 64 ? value : 'unavailable'
}

export async function enforceBurstRateLimit(
  event: H3Event,
  policy: BurstRateLimitPolicy,
  subject?: string,
  options: { telemetry?: boolean } = {}
) {
  const bindingName = BINDING_BY_POLICY[policy]
  const binding = platformEnv(event)?.[bindingName] as RateLimitBinding | undefined
  if (!binding?.limit) {
    if (!isHostedEnvironment(event)) return true
    if (options.telemetry) return false
    throw createError({ statusCode: 503, statusMessage: 'Service temporarily unavailable' })
  }

  try {
    const keySource = subject?.trim() || trustedClientIp(event)
    const result = await binding.limit({ key: `${policy}:${await opaqueKey(keySource)}` })
    if (result.success) return true
    if (options.telemetry) return false
    setResponseHeader(event, 'Retry-After', 60)
    throw createError({ statusCode: 429, statusMessage: 'Too many requests' })
  } catch (error: any) {
    if (error?.statusCode === 429) throw error
    if (options.telemetry) return false
    if (!isHostedEnvironment(event)) return true
    throw createError({ statusCode: 503, statusMessage: 'Service temporarily unavailable' })
  }
}
