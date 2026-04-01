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

export const stripSentryUserPii = (user: Record<string, unknown> | null | undefined) => {
  if (!user || typeof user !== 'object') {
    return
  }

  delete user.email
  delete user.username
  delete user.ip_address
}
