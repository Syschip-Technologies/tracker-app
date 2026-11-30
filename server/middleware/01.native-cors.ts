import {
  defineEventHandler,
  getHeader,
  getRequestURL,
  appendResponseHeader,
  setResponseHeader,
  setResponseStatus
} from 'h3'

// Shipped Capacitor origins: iOS `capacitor://`, Android `https://` (default scheme).
const NATIVE_API_ORIGINS = new Set([
  'capacitor://localhost',
  'https://localhost'
])

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  if (!url.pathname.startsWith('/api/')) {
    return
  }

  const origin = getHeader(event, 'origin')
  if (!origin || !NATIVE_API_ORIGINS.has(origin)) {
    return
  }

  setResponseHeader(event, 'Access-Control-Allow-Origin', origin)
  setResponseHeader(event, 'Access-Control-Allow-Credentials', 'true')
  setResponseHeader(event, 'Access-Control-Allow-Headers', 'authorization, content-type, idempotency-key, x-nuxthub-file-content-type')
  setResponseHeader(event, 'Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  // Upload retries wait as long as a 429 asks (useAppMultipartUpload partRetryDelayMs).
  setResponseHeader(event, 'Access-Control-Expose-Headers', 'retry-after')
  appendResponseHeader(event, 'Vary', 'Origin')

  if (event.node.req.method === 'OPTIONS') {
    // Every app API call carries a Bearer header, so without this each one waits for its own preflight round
    // trip. 600s is WebKit's cap (Chromium allows more); the cache is per URL and method.
    setResponseHeader(event, 'Access-Control-Max-Age', 600)
    setResponseStatus(event, 204)
    return ''
  }
})
