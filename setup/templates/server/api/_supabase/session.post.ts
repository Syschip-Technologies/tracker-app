// Template: server endpoint to set/clear httpOnly supabase cookies
// Copy to: ./server/api/_supabase/session.post.ts

export default defineEventHandler(async (event) => {
  try {
    const body = await readBody<{ event?: string; session?: any }>(event)
    const evt = (body?.event || '').toUpperCase()
    const session = body?.session

    const secure = process.env.NODE_ENV === 'production'
    const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' }

    if (evt === 'SIGNED_OUT') {
      setCookie(event, 'sb-access-token', '', { ...cookieBase, maxAge: 0 })
      setCookie(event, 'sb-refresh-token', '', { ...cookieBase, maxAge: 0 })
      return { ok: true }
    }

    if (session && (evt === 'SIGNED_IN' || evt === 'TOKEN_REFRESHED' || evt === 'INITIAL_SESSION' || evt === 'USER_UPDATED')) {
      const access = session.access_token as string | undefined
      const refresh = session.refresh_token as string | undefined
      const exp = Number(session.expires_at || 0) // seconds (unix epoch)
      const now = Math.floor(Date.now() / 1000)
      const maxAge = exp > now ? Math.max(60, exp - now) : 60 * 60 // fallback 1h

      if (access) setCookie(event, 'sb-access-token', access, { ...cookieBase, maxAge })
      if (refresh) setCookie(event, 'sb-refresh-token', refresh, { ...cookieBase, maxAge: 60 * 60 * 24 * 7 })

      return { ok: true }
    }

    return { ok: true }
  } catch (e: any) {
    event.node.res.statusCode = 400
    return { ok: false, error: e?.message || 'bad request' }
  }
})

