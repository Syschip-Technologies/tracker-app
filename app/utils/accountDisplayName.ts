export function resolveAccountDisplayName(user: unknown, fallback = 'there'): string {
  const currentUser = user as {
    email?: string | null
    user_metadata?: { full_name?: unknown, name?: unknown } | null
  } | null
  const fullName = String(currentUser?.user_metadata?.full_name || currentUser?.user_metadata?.name || '').trim()
  if (fullName) return fullName.split(/\s+/)[0] || fallback

  const email = String(currentUser?.email || '').trim()
  if (email.includes('@')) return email.split('@')[0] || fallback
  return fallback
}
