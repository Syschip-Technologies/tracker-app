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

function isUnexpected(error: H3Error) {
  return error.unhandled === true || error.fatal === true
}

const apiErrorHandler: NitroErrorHandler = (error, event) => {
  if (!getRequestURL(event).pathname.startsWith('/api/')) return

  const unexpected = isUnexpected(error)
  const statusCode = unexpected ? 500 : error.statusCode || 500
  const statusMessage = unexpected ? 'Server Error' : error.statusMessage || 'Server Error'
  const errorId = unexpected ? crypto.randomUUID() : null

  setResponseHeaders(event, {
    ...ERROR_HEADERS,
    ...(errorId ? { 'x-error-id': errorId } : {})
  })
  setResponseStatus(event, statusCode, statusMessage)

  if (errorId) console.error(`api_unexpected_error id=${errorId}`)
  return send(event, JSON.stringify({
    error: true,
    statusCode,
    statusMessage,
    message: unexpected ? 'Unexpected server error.' : statusMessage,
    ...(unexpected ? { errorId } : error.data === undefined ? {} : { data: error.data })
  }))
}

export default apiErrorHandler
