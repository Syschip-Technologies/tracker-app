import type { AuthError } from '@supabase/supabase-js';
import { AuthApiError, AuthSessionMissingError } from '@supabase/supabase-js'
import { useToast } from '@nuxt/ui/composables/useToast'
import { useSupabaseClient, useSupabaseUser } from '#imports'
import { hasJournalDrafts } from '~/utils/journalDraftStore'

type SignOutOutcome = 'success' | 'noop' | 'error' | 'unsynced'

const UNSYNCED_FLUSH_TIMEOUT_MS = 4000

const SAFE_API_ERROR_CODES = new Set([401, 403, 404])
const NATIVE_SIGN_OUT_CLEANUP_TIMEOUT_MS = 1200

const isInvalidSessionError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '')
  const stack = String((value as any)?.stack ?? '')
  const haystack = `${message}\n${stack}`
  return /Unexpected token\s*</i.test(haystack) || /not valid JSON/i.test(haystack)
}

const isAbortAuthError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '')
  const name = String((value as any)?.name ?? '')
  return /abort|AbortError/i.test(name) || /signal.*aborted|aborted/i.test(message)
}

const clearClientAuthState = () => {
  if (!import.meta.client) {
    return
  }

  try {
    // Be precise: only remove Supabase auth tokens/metadata, keep app/user prefs intact.
    // Supabase stores tokens in keys like `sb-<project-ref>-auth-token`.
    const keysToRemove = Object.keys(localStorage).filter((key) =>
      key.startsWith('sb-')
      || key.startsWith('supabase.auth')
      || key === 'supabaseSession'
      || key === 'tracker.auth.native.session.v1'
      || key === 'tracker.auth.native.pending'
      || key === 'tracker.auth.native.callback.seen'
    )

    for (const key of keysToRemove) {
      localStorage.removeItem(key)
    }
  } catch {
    console.warn('[signout] auth_cache_clear_failed')
  }
}

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
      })
    ])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

const cleanupNativeSignOutState = async (
  native: ReturnType<typeof useNativeCapabilities>,
  authorizationToken?: string | null
) => {
  if (!isCapacitorNativeRuntime()) {
    return
  }

  try {
    await withTimeout(Promise.all([
      native.revokeDeviceToken(authorizationToken),
      native.revokeMediaAccess(authorizationToken)
    ]), NATIVE_SIGN_OUT_CLEANUP_TIMEOUT_MS)
  } catch {
    console.warn('[signout] native_cleanup_timeout')
  }
}

export const useSignOut = () => {
  const supabase = useSupabaseClient()
  const toast = useToast()
  const router = useRouter()
  const native = useNativeCapabilities()

  // App-wide: sign-out buttons and settings guards read it while the flow runs.
  const signingOut = useState<boolean>('auth.signing-out', () => false)
  // Opens the single unsynced-changes confirmation (SignOutUnsyncedDialog in app.vue).
  const unsyncedConfirmOpen = useState<boolean>('auth.signout-unsynced', () => false)
  const preferences = useUserPreferences()
  const supabaseUser = useSupabaseUser()
  // Unsaved journal drafts stay on this device for this account (T0058, owner 2026-11-16): warn, never delete.
  const hasUnsavedJournal = () => {
    const user = supabaseUser.value as { id?: string; sub?: string } | null
    const userId = user?.id || user?.sub
    return Boolean(userId && hasJournalDrafts(userId))
  }

  // Background sync stays silent; sign-out is the one moment it can strand changes. Unsynced
  // preferences and journal drafts are kept per account on this device, so they only reach the
  // server when this account signs in here again. Try to sync first and ask only if that fails.
  const flushPendingChanges = async () => {
    if (!preferences.pendingSync.value) return !hasUnsavedJournal()
    try {
      await withTimeout(preferences.persistNow(), UNSYNCED_FLUSH_TIMEOUT_MS)
    } catch { /* fall through to the check */ }
    return !preferences.pendingSync.value && !hasUnsavedJournal()
  }

  const loginTarget = () => isCapacitorNativeRuntime() ? '/native-launch' : '/login'

  // Leave the app while the session still exists: its views unmount before the session clears, so nothing
  // refetches or renders 401s, and the clicked button's spinner covers the wait instead of a splash.
  // The guest middleware, login page and native launch page let a signing-out session through.
  const leaveApp = async () => {
    if (!import.meta.client) return false
    try {
      return !(await router.replace(loginTarget()))
    } catch {
      return false
    }
  }

  const redirectToLogin = async () => {
    const target = loginTarget()
    if (import.meta.client) {
      try {
        await router.replace(target)
      } catch {
        window.location.href = target
      }
    } else {
      await navigateTo(target)
    }
  }

  const handleExpectedError = (error: AuthError | null): boolean => {
    if (!error) {
      return true
    }

    if (error instanceof AuthSessionMissingError) {
      return true
    }

    if (error instanceof AuthApiError && SAFE_API_ERROR_CODES.has(error.status ?? 0)) {
      return true
    }

    return false
  }

  const signOut = async (options: { force?: boolean } = {}): Promise<SignOutOutcome> => {
    if (signingOut.value) {
      return 'noop'
    }

    signingOut.value = true
    // Load the login route during the pending-changes flush, so leaving the app is immediate.
    if (import.meta.client) void preloadRouteComponents(loginTarget()).catch(() => undefined)
    if (!options.force && !(await flushPendingChanges())) {
      signingOut.value = false
      unsyncedConfirmOpen.value = true
      return 'unsynced'
    }
    unsyncedConfirmOpen.value = false

    try {
      let sessionResult: Awaited<ReturnType<typeof supabase.auth.getSession>>
      try {
        sessionResult = await supabase.auth.getSession()
      } catch (error) {
        if (isInvalidSessionError(error) || isAbortAuthError(error)) {
          sessionResult = { data: { session: null }, error: null } as Awaited<ReturnType<typeof supabase.auth.getSession>>
        } else {
          throw error
        }
      }
      if (!sessionResult.data.session) {
        clearClientAuthState()
        void cleanupNativeSignOutState(native)
        await redirectToLogin()
        return 'success'
      }

      const nativeCleanup = cleanupNativeSignOutState(native, sessionResult.data.session.access_token)
      const left = await leaveApp()

      // Push-token and media revokes authenticate with this session, so they must reach the server
      // before any sign-out ends it: even scope 'local' calls /logout for the current session.
      // Bounded by the cleanup timeout.
      await nativeCleanup

      // Fast local sign-out to avoid network hangs
      try {
        await supabase.auth.signOut({ scope: 'local' as any })
      } catch { /* ignore */ }

      // Best-effort global revoke with a short timeout
      try {
        const revoke = supabase.auth.signOut()
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('revoke-timeout')), 1500))
        await Promise.race([revoke, timeout])
      } catch (err: any) {
        if (!handleExpectedError(err) && !isAbortAuthError(err)) {
          console.warn('[signout] global_signout_failed')
        }
      }

      clearClientAuthState()

      if (!left) await redirectToLogin()
      return 'success'
    } catch {
      console.error('[signout] request_failed')
      toast.add({
        title: 'Sign out failed',
        description: 'Failed to sign out. Please try again.',
        color: 'error',
        icon: 'i-lucide-x-circle',
      })
      return 'error'
    } finally {
      signingOut.value = false
    }
  }

  return {
    signOut,
    signingOut,
    unsyncedConfirmOpen,
  }
}
