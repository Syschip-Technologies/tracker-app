import { publicPageAt } from '../domain/publicFunnel'

type SentryValue = Record<string, any>

const SAFE_LEVELS = new Set(['fatal', 'error', 'warning', 'log', 'info', 'debug'])
const SAFE_PLATFORMS = new Set(['javascript', 'node', 'browser'])
const SAFE_ENVIRONMENTS = new Set(['production', 'preview', 'development', 'test'])
const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])
const SAFE_EXCEPTION_TYPES = new Set([
  'Error', 'HandledError', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError',
  'URIError', 'AggregateError', 'AbortError', 'FetchError', 'H3Error', 'ZodError'
])
const SAFE_FEATURES = new Set(['preferences', 'journal_search', 'journal', 'habits'])
const SAFE_OPERATIONS = new Set([
  'persist_preferences', 'load_preferences', 'search', 'load_data', 'save_day', 'refresh',
  'update_habit', 'create_habit', 'delete_habit', 'persist_order'
])

function safeText(value: unknown, max = 80) {
  return typeof value === 'string' && /^[A-Za-z0-9_.:@/-]+$/.test(value) ? value.slice(0, max) : undefined
}

function safeHttpMethod(value: unknown) {
  const method = String(value || '').toUpperCase()
  return SAFE_HTTP_METHODS.has(method) ? method : undefined
}

function safeRelease(value: unknown) {
  if (typeof value !== 'string') return undefined
  return /^(?:[a-f0-9]{7,64}|v?\d{1,5}(?:\.\d{1,5}){1,3}(?:-[A-Za-z0-9.-]{1,40})?)$/i.test(value)
    ? value.slice(0, 80)
    : undefined
}

function safeOpaqueAccountId(value: unknown) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
    ? value
    : undefined
}

const SAFE_ROUTE_SEGMENTS = new Set([
  'api', 'account', 'deletion', 'challenge', 'verify', 'export', 'exports', 'download', 'retry',
  'analytics', 'consent', 'session', 'app-data', 'auth', 'resend-verification', 'signup-existing', 'billing', 'customer',
  'offers', 'claim', 'convert', 'dismiss', 'refresh', 'status', 'webhooks', 'revenuecat', 'bridge',
  'envelope', 'day', 'media', 'display', 'thumb', 'order', 'dev', 'habits',
  'chart-meta', 'configs', 'entries', 'by-date', 'home', 'resurfacing', 'action', 'seen', 'internal',
  'account-data', 'deletions', 'process', 'resolve', 'diagnostics', 'media-backfill', 'webhook-replay', 'journal',
  'meta', 'metadata-cleanup', 'metadata-usage', 'blob', 'reservations', 'upload-session', 'attached',
  'upload', 'native', 'push-token', 'notifications', 'occurrences', 'observe', 'preferences', 'reminders',
  'contextual-offer', 'schedules', 'settings', 'retention', 'activity', 'reviews', 'weekly', 'history-seen',
  'reflection', 'summary', 'search', 'story', 'bucket', 'categories', 'references', 'event-media-drafts',
  'events', 'ingestions', 'commit', 'capabilities', 'phases', 'plans', 'index', 'original', 'abort',
  'multipart', 'complete', 'parts'
])

const SAFE_PAGE_ROUTES = new Set([
  '/', '/pricing', '/privacy', '/terms', '/delete-account', '/login', '/confirm', '/forgot-password', '/update-password',
  '/native-launch', '/app', '/app/journal', '/app/habits', '/app/story', '/app/settings'
])

export function sentryRouteTemplate(value?: string | null) {
  if (!value) return undefined
  let pathname = ''
  try {
    pathname = new URL(value, 'https://telemetry.invalid').pathname
  } catch {
    pathname = String(value).split(/[?#]/, 1)[0] || ''
  }
  if (!pathname.startsWith('/')) return undefined
  if (pathname.startsWith('/_nuxt/')) {
    const asset = pathname.split('/').pop()?.replace(/[^A-Za-z0-9._-]/g, '')
    return asset ? `/_nuxt/${asset.slice(0, 120)}` : '/_nuxt/[asset]'
  }
  if (/^\/u\/[^/]+/.test(pathname)) return '/u/[capability]'
  if (pathname.startsWith('/api/notifications/preview/')) return '/api/notifications/preview/[capability]'
  if (/^\/api\/media\/upload-session\/[^/]+/.test(pathname)) {
    pathname = pathname.replace(/^\/api\/media\/upload-session\/[^/]+/, '/api/media/upload-session/[capability]')
  }
  if (pathname.startsWith('/api/media/blob/')) return '/api/media/blob/[private]'
  if (pathname.startsWith('/api/')) {
    return pathname.split('/').map((segment, index) => {
      if (index === 0 || segment === '[capability]' || SAFE_ROUTE_SEGMENTS.has(segment)) return segment
      return '[id]'
    }).join('/').slice(0, 240)
  }
  if (SAFE_PAGE_ROUTES.has(pathname)) return pathname
  // Public comparison and guide pages are fixed, non-personal paths (lib/domain/publicFunnel.ts).
  if (publicPageAt(pathname)) return pathname.replace(/\/+$/, '') || '/'
  if (pathname.startsWith('/app/settings/')) return '/app/settings/[section]'
  return '/[route]'
}

function sentryStackLocation(value?: string | null) {
  if (!value) return undefined
  const route = sentryRouteTemplate(value)
  if (route?.startsWith('/_nuxt/')) return route
  const normalized = String(value).split(/[?#]/, 1)[0].replaceAll('\\', '/')
  const match = /(?:^|\/)(app|server|lib)\/([A-Za-z0-9_./[\]-]{1,220})$/.exec(normalized)
  return match ? `/${match[1]}/${match[2]}` : route
}

function safeStatus(value: unknown) {
  const status = Number(value)
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined
}

function sanitizeFrame(frame: SentryValue) {
  const filename = sentryStackLocation(frame?.filename || frame?.abs_path)
  const functionName = safeText(frame?.function, 100)
  const lineno = Number.isInteger(frame?.lineno) && frame.lineno >= 0 ? Math.min(frame.lineno, 10_000_000) : undefined
  const colno = Number.isInteger(frame?.colno) && frame.colno >= 0 ? Math.min(frame.colno, 100_000) : undefined
  return {
    ...(filename ? { filename } : {}),
    ...(functionName ? { function: functionName } : {}),
    ...(lineno !== undefined ? { lineno } : {}),
    ...(colno !== undefined ? { colno } : {}),
    ...(typeof frame?.in_app === 'boolean' ? { in_app: frame.in_app } : {})
  }
}

function sanitizeTags(tags: SentryValue | undefined) {
  if (!tags) return undefined
  const output: Record<string, string> = {}
  if (tags.handled === 'true' || tags.handled === true) output.handled = 'true'
  if (SAFE_FEATURES.has(String(tags.error_feature))) output.error_feature = String(tags.error_feature)
  if (SAFE_OPERATIONS.has(String(tags.error_operation))) output.error_operation = String(tags.error_operation)
  if (tags.error_surface === 'client') output.error_surface = 'client'
  const status = safeStatus(tags.http_status)
  if (status) output.http_status = String(status)
  if (tags.query_len !== undefined) {
    const length = Number(tags.query_len)
    if (Number.isInteger(length) && length >= 0) output.query_len = String(Math.min(length, 10_000))
  }
  if (tags.has_content === true || tags.has_content === false || tags.has_content === 'true' || tags.has_content === 'false') {
    output.has_content = String(tags.has_content)
  }
  return Object.keys(output).length ? output : undefined
}

export function sanitizeSentryBreadcrumb(breadcrumb: SentryValue | null | undefined) {
  if (!breadcrumb || !['fetch', 'xhr', 'http'].includes(String(breadcrumb.category))) return null
  const route = sentryRouteTemplate(breadcrumb.data?.url)
  const method = safeHttpMethod(breadcrumb.data?.method)
  const statusCode = safeStatus(breadcrumb.data?.status_code)
  if (!route && !method && !statusCode) return null
  return {
    category: 'http',
    type: 'http',
    level: SAFE_LEVELS.has(String(breadcrumb.level)) ? breadcrumb.level : 'info',
    data: {
      ...(route ? { url: route } : {}),
      ...(method ? { method } : {}),
      ...(statusCode ? { status_code: statusCode } : {})
    }
  }
}

export function sanitizeSentryEvent(event: SentryValue | null | undefined) {
  if (!event || typeof event !== 'object') return null
  if (event.type !== undefined && event.type !== 'error') return null
  const tags = sanitizeTags(event.tags)
  const values = Array.isArray(event.exception?.values)
    ? event.exception.values.slice(0, 4).map((item: SentryValue) => ({
        type: SAFE_EXCEPTION_TYPES.has(String(item?.type)) ? String(item.type) : 'Error',
        value: 'application_error',
        ...(Array.isArray(item?.stacktrace?.frames)
          ? { stacktrace: { frames: item.stacktrace.frames.slice(-100).map(sanitizeFrame) } }
          : {})
      }))
    : undefined
  const route = sentryRouteTemplate(event.request?.url)
  const method = safeHttpMethod(event.request?.method)
  const breadcrumbs = Array.isArray(event.breadcrumbs)
    ? event.breadcrumbs.map(sanitizeSentryBreadcrumb).filter(Boolean).slice(-40)
    : undefined
  const userId = safeOpaqueAccountId(event.user?.id)
  const eventId = typeof event.event_id === 'string' && /^[a-f0-9]{32}$/i.test(event.event_id) ? event.event_id : undefined
  const output: SentryValue = {
    ...(eventId ? { event_id: eventId } : {}),
    message: 'application_error',
    ...(SAFE_LEVELS.has(String(event.level)) ? { level: event.level } : { level: 'error' }),
    ...(SAFE_PLATFORMS.has(String(event.platform)) ? { platform: event.platform } : {}),
    ...(SAFE_ENVIRONMENTS.has(String(event.environment)) ? { environment: event.environment } : {}),
    ...(safeRelease(event.release) ? { release: safeRelease(event.release) } : {}),
    ...(safeRelease(event.dist) ? { dist: safeRelease(event.dist) } : {}),
    ...(values?.length ? { exception: { values } } : {}),
    ...(route || method ? { request: { ...(route ? { url: route } : {}), ...(method ? { method } : {}) } } : {}),
    ...(userId ? { user: { id: userId } } : {}),
    ...(tags ? { tags } : {}),
    ...(breadcrumbs?.length ? { breadcrumbs } : {})
  }
  if (tags?.handled) {
    output.fingerprint = ['handled', tags.error_feature || 'unknown', tags.error_operation || 'unknown', tags.http_status || 'none']
  }
  return output
}

export const stripUrlQuery = sentryRouteTemplate
export const stripSensitiveUrl = sentryRouteTemplate
export const stripSentryUserPii = (user: SentryValue | null | undefined) => {
  if (!user) return
  for (const key of Object.keys(user)) if (key !== 'id') Reflect.deleteProperty(user, key)
}
export const stripLifeSetupRequestContent = (request: SentryValue | null | undefined) => {
  if (!request) return
  for (const key of ['data', 'query_string', 'cookies', 'headers']) Reflect.deleteProperty(request, key)
}
export const stripSensitiveAccountRequestContent = stripLifeSetupRequestContent
