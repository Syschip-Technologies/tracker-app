export function useAuthSession() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const ready = useState<boolean>('auth:ready', () => false)

  if (import.meta.client && !ready.value) {
    // One-shot initialization
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        // Ensure server cookies synced at least once (plugin does it too)
        await $fetch('/api/_supabase/session', { method: 'POST', body: { event: 'INITIAL_SESSION', session } })
      } catch {}
      ready.value = true
    })()

    // Keep ready true and sync cookies on auth events
    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        ready.value = true
        try {
          await $fetch('/api/_supabase/session', { method: 'POST', body: { event, session } })
        } catch {}
      } else if (event === 'SIGNED_OUT') {
        ready.value = true
        try {
          await $fetch('/api/_supabase/session', { method: 'POST', body: { event } })
        } catch {}
      }
    })
  }

  return { ready, user }
}

