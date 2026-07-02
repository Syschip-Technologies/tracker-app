export default defineNuxtPlugin(async () => {
  await callOnce('supabase-session-bootstrap', async () => {
    const supabase = useSupabaseClient();
    const currentSession = useSupabaseSession();
    const currentUser = useSupabaseUser();
    const { ready: authBootstrapReady, serviceUnavailable } = useAuthBootstrap();
    authBootstrapReady.value = false;

    const isAbortSessionError = (value: unknown) => {
      const msg = String((value as any)?.message || value || '');
      const name = String((value as any)?.name || '');
      return /abort|AbortError/i.test(name) || /signal.*aborted|aborted/i.test(msg);
    };

    const isNetworkSessionError = (value: unknown) => {
      const msg = String((value as any)?.message || value || '');
      return /fetch failed|network|timed out|etimedout|econn|failed to fetch/i.test(msg);
    };

    const syncAuthState = async (sessionOverride?: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']) => {
      const session = sessionOverride ?? (await supabase.auth.getSession()).data.session;
      currentSession.value = session as any;

      if (!session?.user) {
        currentUser.value = null;
        return;
      }

      try {
        const { data } = await supabase.auth.getClaims();
        currentUser.value = (data?.claims ?? session.user) as any;
      } catch {
        currentUser.value = session.user as any;
      }
    };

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
    }

    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        await syncAuthState(session);
        authBootstrapReady.value = true;
        serviceUnavailable.value = false;
      } else if (event === 'SIGNED_OUT') {
        currentSession.value = null;
        currentUser.value = null;
        authBootstrapReady.value = true;
        serviceUnavailable.value = false;
      }
    });
  });
});
