export const stripUrlQuery = (value?: string | null) => {
  if (!value) {
    return value ?? undefined
  }

  const queryIndex = value.indexOf('?')
  if (queryIndex === -1) {
    return value
  }

  return value.slice(0, queryIndex)
}

export const stripSensitiveUrl = (value?: string | null) => {
  const withoutQuery = stripUrlQuery(value)
  if (!withoutQuery) return withoutQuery
  return withoutQuery
    .replace(/\/api\/media\/upload-session\/[^/]+(?:\/.*)?/g, '/api/media/upload-session/[redacted]')
    .replace(/\/api\/media\/blob\/.*$/g, '/api/media/blob/[private-media]')
    .replace(/\/api\/media\/(?!upload-session(?:\/|$)|blob(?:\/|$))[^/]+/g, '/api/media/[media]')
    .replace(/\/u\/[^/]+/g, '/u/[redacted]')
    .replace(/\/api\/account\/exports\/[^/]+/g, '/api/account/exports/[operation]')
    .replace(/\/api\/internal\/account-data\/(exports|deletions)\/[^/]+/g, '/api/internal/account-data/$1/[operation]')
}

export const stripSentryUserPii = (user: Record<string, unknown> | null | undefined) => {
  if (!user || typeof user !== 'object') {
    return
  }

  delete user.email
  delete user.username
  delete user.ip_address
}

export const stripLifeSetupRequestContent = (request: Record<string, unknown> | null | undefined) => {
  if (!request || typeof request !== 'object') return;
  const url = typeof request.url === 'string' ? request.url : '';
  if (!url.includes('/api/story/ingestions')) return;
  delete request.data;
  delete request.query_string;
  delete request.cookies;
};

export const stripSensitiveAccountRequestContent = (request: Record<string, unknown> | null | undefined) => {
  if (!request || typeof request !== 'object') return
  const url = typeof request.url === 'string' ? request.url : ''
  request.url = stripSensitiveUrl(url)
  const headers = request.headers as Record<string, unknown> | undefined
  if (headers) {
    delete headers.authorization
    delete headers.Authorization
    delete headers.cookie
    delete headers.Cookie
  }
  const sensitive = url.includes('/api/account/deletion')
    || url.includes('/api/account/exports')
    || url.includes('/api/internal/account-data')
    || url.includes('/api/media/upload-session')
    || url.includes('/api/media/blob')
  if (!sensitive) return
  delete request.data
  delete request.query_string
  delete request.cookies
  if (headers) {
    delete headers['idempotency-key']
    delete headers['Idempotency-Key']
  }
}
