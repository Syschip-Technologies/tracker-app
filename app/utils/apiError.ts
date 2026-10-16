// The user-facing reason for a failed request. An API error's reason is in its response body (h3 createError:
// { statusMessage, message, data }); a FetchError's own statusMessage/message come from the HTTP status line,
// which HTTP/2 (production) sends without text, so they are never shown. Other errors use their message.
type ErrorBody = { statusMessage?: unknown, message?: unknown }

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : ''

export function isFetchFailure(error: unknown) {
  const value = error as { name?: string, response?: unknown } | null
  return value?.name === 'FetchError' || value?.response !== undefined
}

export function apiErrorMessage(error: unknown, fallback: string) {
  const value = error as { data?: unknown, message?: unknown } | null
  const body = (value?.data && typeof value.data === 'object' ? value.data : {}) as ErrorBody
  const reason = text(body.message) || text(body.statusMessage) || text(value?.data)
  if (reason) return reason
  if (isFetchFailure(error)) return fallback
  return text(value?.message) || fallback
}
