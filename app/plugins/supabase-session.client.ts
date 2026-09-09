import type { Session } from '@supabase/supabase-js';

const CLAIMS_REFRESH_TIMEOUT_MS = 1500;

export default defineNuxtPlugin(async () => {
  // App-lifetime identity invalidation must survive closing the billing surface.
  useBilling();
  await callOnce('supabase-session-bootstrap', async () => {
    const supabase = useSupabaseClient();
    const currentSession = useSupabaseSession();
    const currentUser = useSupabaseUser();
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
            timer = setTimeout(() => reject(new Error('claims-refresh-timeout')), timeoutMs);
          })
        ]);
      } finally {
        if (timer) {
          clearTimeout(timer);
        }
      }
    };

    const applySessionState = (session: Session | null) => {
      currentSession.value = session as any;

      if (!session?.user) {
        currentUser.value = null;
        return;
      }

      currentUser.value = session.user as any;
    };

    const refreshClaims = async (session: Session) => {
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

    const syncAuthState = async (sessionOverride?: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']) => {
      const session = sessionOverride ?? (await supabase.auth.getSession()).data.session ?? null;
      applySessionState(session);
      if (session?.user) {
        void refreshClaims(session);
      }
    };

    const hydratedSession = currentSession.value as Session | null;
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
        const { data, error } = await supabase.auth.getSession();
        if (error && isAbortSessionError(error)) {
          serviceUnavailable.value = false;
        } else if (error && isNetworkSessionError(error)) {
          serviceUnavailable.value = true;
        } else {
          serviceUnavailable.value = false;
          await syncAuthState(data.session);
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
        currentSession.value = null;
        currentUser.value = null;
        authBootstrapReady.value = true;
        authResolving.value = false;
        serviceUnavailable.value = false;
      }
    });
  });
});
