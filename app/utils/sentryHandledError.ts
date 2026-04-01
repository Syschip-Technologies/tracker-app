import * as Sentry from '@sentry/nuxt'

export type HandledErrorCaptureContext = {
  feature: string
  operation: string
  level?: 'warning' | 'error'
  statusCode?: number | null
  tags?: Record<string, string | number | boolean | null | undefined>
}

type ErrorLikeWithStatus = {
  response?: { status?: number }
  statusCode?: number
}

const asError = (value: unknown, feature: string, operation: string) => {
  if (value instanceof Error) {
    return value
  }

  const fallback = new Error(`Handled ${feature}.${operation} failure`)
  if (typeof value === 'string' && value.trim().length > 0) {
    fallback.message = value
  }
  return fallback
}

export const extractStatusCode = (value: unknown) => {
  const candidate = value as ErrorLikeWithStatus | null | undefined
  const status = candidate?.response?.status ?? candidate?.statusCode
  return Number.isFinite(status) ? Number(status) : null
}

export const captureHandledError = (error: unknown, context: HandledErrorCaptureContext) => {
  if (import.meta.server) {
    return null
  }

  const runtimeConfig = useRuntimeConfig()
  if (!runtimeConfig.public.sentry?.dsn) {
    return null
  }

  const statusCode = Number.isFinite(context.statusCode)
    ? Number(context.statusCode)
    : extractStatusCode(error)

  return Sentry.withScope((scope) => {
    scope.setLevel(context.level || 'warning')
    scope.setTag('handled', 'true')
    scope.setTag('error_feature', context.feature)
    scope.setTag('error_operation', context.operation)
    scope.setTag('error_surface', 'client')

    if (Number.isFinite(statusCode)) {
      scope.setTag('http_status', String(statusCode))
    }

    if (context.tags) {
      for (const [key, rawValue] of Object.entries(context.tags)) {
        if (rawValue === null || typeof rawValue === 'undefined') {
          continue
        }
        scope.setTag(key, String(rawValue))
      }
    }

    scope.setFingerprint([
      'handled',
      context.feature,
      context.operation,
      Number.isFinite(statusCode) ? String(statusCode) : 'none'
    ])

    return Sentry.captureException(asError(error, context.feature, context.operation))
  })
}
