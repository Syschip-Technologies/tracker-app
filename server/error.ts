import type { H3Error } from 'h3'
import { getRequestURL, send, setResponseHeaders, setResponseStatus } from 'h3'
import type { NitroErrorHandler } from 'nitropack/types'

const ERROR_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "script-src 'none'; frame-ancestors 'none';",
  'content-type': 'application/json',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY'
} as const

// Handlers parse input with zod and let the ZodError propagate; that is a client
// error, not a server fault, so it answers 400 and stays out of the error logs.
function isValidationError(error: H3Error) {
  return (error.cause as { name?: unknown } | undefined)?.name === 'ZodError'
}

function isUnexpected(error: H3Error) {
  return !isValidationError(error) && (error.unhandled === true || error.fatal === true)
}

const apiErrorHandler: NitroErrorHandler = (error, event) => {
  if (!getRequestURL(event).pathname.startsWith('/api/')) return

  const unexpected = isUnexpected(error)
  const invalid = isValidationError(error)
  const statusCode = unexpected ? 500 : invalid ? 400 : error.statusCode || 500
  const statusMessage = unexpected ? 'Server Error' : invalid ? 'Invalid request' : error.statusMessage || 'Server Error'
  const errorId = unexpected ? crypto.randomUUID() : null

  setResponseHeaders(event, {
    ...ERROR_HEADERS,
    ...(errorId ? { 'x-error-id': errorId } : {})
  })
  setResponseStatus(event, statusCode, statusMessage)

  // Route pattern and error class only: never the URL, payload or message, which can carry user data.
  if (errorId) {
    const route = (event.context.matchedRoute as { path?: string } | undefined)?.path ?? 'unmatched'
    const name = (error.cause as { name?: unknown } | undefined)?.name
    console.error('api_unexpected_error', {
      id: errorId,
      method: event.method,
      route,
      error: typeof name === 'string' ? name.slice(0, 40) : 'unknown'
    })
  }
  return send(event, JSON.stringify({
    error: true,
    statusCode,
    statusMessage,
    message: unexpected ? 'Unexpected server error.' : statusMessage,
    ...(unexpected ? { errorId } : invalid || error.data === undefined ? {} : { data: error.data })
  }))
}

export default apiErrorHandler
