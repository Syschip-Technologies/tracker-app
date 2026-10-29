import type { Session } from '@supabase/supabase-js';
import {
  invalidateCurrentAccountClientOperations,
  isAuthoritativeMissingAccountError,
  purgeCurrentAccountClientData
} from '~/utils/accountDeletionClient';

const CLAIMS_REFRESH_TIMEOUT_MS = 1500;
const SESSION_BOOTSTRAP_TIMEOUT_MS = 8000;

export default defineNuxtPlugin(() => {
  // Public pages can mount immediately; protected navigation owns the auth gate.
  // App-lifetime identity invalidation must survive closing the billing surface.
  useBilling();
  void callOnce('supabase-session-bootstrap', async () => {
    const supabase = useSupabaseClient();
    const currentSession = useSupabaseSession();
    const currentUser = useSupabaseUser();
    const nuxtState = useNuxtApp().payload.state as Record<string, unknown>;
    const { resetAnalyticsUser } = useAnalytics();
    const {
      ready: authBootstrapReady,
      resolving: authResolving,
      ssrPending,
      serviceUnavailable
    } = useAuthBootstrap();

    onNuxtReady(() => {
      ssrPending.value = false;
    });

    const isAbortSessionError = (value: unknown) => {
      const msg = String((value as any)?.message || value || '');
      const name = String((value as any)?.name || '');
      return /abort|AbortError/i.test(name) || /signal.*aborted|aborted/i.test(msg);
    };

    const isNetworkSessionError = (value: unknown) => {
      const msg = String((value as any)?.message || value || '');
      return /fetch failed|network|timed out|etimedout|econn|failed to fetch/i.test(msg);
    };

    const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Authentication timed out')), timeoutMs);
          })
        ]);
      } finally {
        if (timer) {
          clearTimeout(timer);
        }
      }
    };

    let lastAuthenticatedSession: { userId: string; accessToken: string } | null = null;
    const applySessionState = (session: Session | null) => {
      const previous = currentSession.value as Session | null;
      if ((previous?.user?.id ?? null) !== (session?.user?.id ?? null)) {
        invalidateCurrentAccountClientOperations();
      }
      currentSession.value = session as any;

      if (!session?.user) {
        currentUser.value = null;
        return;
      }

      currentUser.value = session.user as any;
      lastAuthenticatedSession = { userId: session.user.id, accessToken: session.access_token };
    };

    const purgeRemotelyDeletedSession = async (candidate: NonNullable<typeof lastAuthenticatedSession>) => {
      const validation = await supabase.auth.getUser(candidate.accessToken)
        .catch((error) => ({ data: { user: null }, error } as any));
      if (validation.data.user || !isAuthoritativeMissingAccountError(validation.error)) return;
      const currentId = () => {
        const value = currentUser.value as { id?: string; sub?: string } | null;
        return value?.id || value?.sub || null;
      };
      const isNotAnotherAccount = () => !currentId() || currentId() === candidate.userId;
      const cleaned = await purgeCurrentAccountClientData(candidate.userId, {
        nuxtState,
        isAccountCurrent: isNotAnotherAccount
      });
      if (!cleaned || !isNotAnotherAccount()) return;
      resetAnalyticsUser();
      window.location.replace('/login?accountDeleted=1');
    };

    const refreshClaims = async (session: Session) => {
      if (isOAuthPopupWindow()) return;
      try {
        const { data } = await withTimeout(supabase.auth.getClaims(), CLAIMS_REFRESH_TIMEOUT_MS);
        if ((currentSession.value as any)?.access_token !== session.access_token) {
          return;
        }
        currentUser.value = (data?.claims ?? session.user) as any;
      } catch {
        if ((currentSession.value as any)?.access_token === session.access_token) {
          currentUser.value = session.user as any;
        }
      }
    };

    const syncAuthState = (session: Session | null) => {
      applySessionState(session);
      if (session?.user) {
        void refreshClaims(session);
      }
    };

    const hydratedSession = currentSession.value as Session | null;
    if (hydratedSession?.user) {
      lastAuthenticatedSession = { userId: hydratedSession.user.id, accessToken: hydratedSession.access_token };
    }
    if (hydratedSession || currentUser.value) {
      authBootstrapReady.value = true;
      authResolving.value = false;
      serviceUnavailable.value = false;
      if (hydratedSession?.user) {
        void refreshClaims(hydratedSession);
      }
    } else {
      authBootstrapReady.value = false;
      authResolving.value = true;

      try {
        const { data, error } = await withTimeout(supabase.auth.getSession(), SESSION_BOOTSTRAP_TIMEOUT_MS);
        if (error && isAbortSessionError(error)) {
          serviceUnavailable.value = false;
        } else if (error && isNetworkSessionError(error)) {
          serviceUnavailable.value = true;
        } else {
          serviceUnavailable.value = false;
          syncAuthState(data.session);
        }
      } catch (e: any) {
        if (isAbortSessionError(e)) {
          serviceUnavailable.value = false;
        } else if (isNetworkSessionError(e)) {
          serviceUnavailable.value = true;
          currentSession.value = null;
          currentUser.value = null;
        } else {
          serviceUnavailable.value = false;
          currentSession.value = null;
          currentUser.value = null;
        }
      } finally {
        authBootstrapReady.value = true;
        authResolving.value = false;
      }
    }

    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        applySessionState(session);
        authBootstrapReady.value = true;
        authResolving.value = false;
        serviceUnavailable.value = false;
        if (session?.user) {
          void refreshClaims(session);
        }
      } else if (event === 'SIGNED_OUT') {
        const deletedCandidate = lastAuthenticatedSession;
        applySessionState(null);
        lastAuthenticatedSession = null;
        authBootstrapReady.value = true;
        authResolving.value = false;
        serviceUnavailable.value = false;
        // Admin hard deletion can invalidate refresh before another API request
        // reaches the lifecycle gate. Only an authoritative missing-user result
        // triggers private-data purge; ordinary sign-out and network/JWT errors do not.
        if (deletedCandidate) void purgeRemotelyDeletedSession(deletedCandidate);
      }
    });
  });
});
