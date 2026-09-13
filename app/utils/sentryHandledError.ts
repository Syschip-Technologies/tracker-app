import * as Sentry from '@sentry/nuxt'

export type HandledErrorCaptureContext = {
  feature: 'preferences' | 'journal_search' | 'journal' | 'habits'
  operation: 'persist_preferences' | 'load_preferences' | 'search' | 'load_data' | 'save_day' | 'refresh'
    | 'update_habit' | 'create_habit' | 'delete_habit' | 'persist_order'
  level?: 'warning' | 'error'
  statusCode?: number | null
  tags?: Record<string, string | number | boolean | null | undefined>
}

type ErrorLikeWithStatus = {
  response?: { status?: number }
  statusCode?: number
}

const asError = (value: unknown, feature: string, operation: string) => {
  void value
  void feature
  void operation
  const sanitized = new Error('application_error')
  sanitized.name = 'HandledError'
  return sanitized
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

  if (!Sentry.getClient()) {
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
        if (key !== 'query_len' && key !== 'has_content') continue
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
