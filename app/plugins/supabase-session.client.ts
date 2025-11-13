export default defineNuxtPlugin(async () => {
  const supabase = useSupabaseClient()

  const toPOJOSession = (session: any | null) => {
    if (!session) return null
    const { access_token, refresh_token, expires_at, token_type, user } = session as any
    return {
      access_token,
      refresh_token,
      expires_at,
      token_type,
      user: user ? { id: user.id, email: user.email, role: user.role, app_metadata: user.app_metadata } : null
    }
  }

  const clearInvalidLocalSession = async () => {
    try { await supabase.auth.signOut({ scope: 'local' as any }) } catch {}
    try { await $fetch('/api/_supabase/session', { method: 'POST', body: { event: 'SIGNED_OUT' } }) } catch {}
  }

  // Initial sync at app boot with graceful handling of invalid/expired refresh tokens
  try {
    const { data, error } = await supabase.auth.getSession()
    const session = data?.session ?? null

    // If Supabase reports a refresh error or we don't have a refresh token, clear local state quietly
    if (error && /refresh token/i.test(String(error.message))) {
      await clearInvalidLocalSession()
    } else if (session && !session.refresh_token) {
      await clearInvalidLocalSession()
    } else {
      await $fetch('/api/_supabase/session', { method: 'POST', body: { event: 'INITIAL_SESSION', session: toPOJOSession(session) } })
    }
  } catch (e: any) {
    const msg = String(e?.message || '')
    if (/invalid refresh token|refresh token not found/i.test(msg)) {
      await clearInvalidLocalSession()
    }
    // Otherwise ignore silently on first boot
  }

  // Sync on auth state changes (use a serializable subset to avoid dev log serialization warnings)
  supabase.auth.onAuthStateChange(async (event, session) => {
    try {
      await $fetch('/api/_supabase/session', {
        method: 'POST',
        body: { event, session: toPOJOSession(session) }
      })
    } catch {}
  })
})
