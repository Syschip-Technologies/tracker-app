import type { Session } from '@supabase/supabase-js';

const CLAIMS_REFRESH_TIMEOUT_MS = 1500;
const NATIVE_SESSION_STORAGE_KEY = 'tracker.auth.native.session.v1';

type NativeStoredSession = {
  access_token: string;
  refresh_token: string;
};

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

    const readNativeStoredSession = (): NativeStoredSession | null => {
      if (!isCapacitorNativeRuntime()) {
        return null;
      }

      try {
        const raw = localStorage.getItem(NATIVE_SESSION_STORAGE_KEY);
        if (!raw) {
          return null;
        }

        const parsed = JSON.parse(raw) as Partial<NativeStoredSession>;
        if (typeof parsed.access_token !== 'string' || typeof parsed.refresh_token !== 'string') {
          localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY);
          return null;
        }

        return {
          access_token: parsed.access_token,
          refresh_token: parsed.refresh_token
        };
      } catch {
        try {
          localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY);
        } catch {
          // ignore unavailable storage
        }
        return null;
      }
    };

    const persistNativeSession = (session: Session | null) => {
      if (!isCapacitorNativeRuntime()) {
        return;
      }

      try {
        if (!session?.access_token || !session.refresh_token) {
          localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY);
          return;
        }

        localStorage.setItem(NATIVE_SESSION_STORAGE_KEY, JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token
        } satisfies NativeStoredSession));
      } catch {
        // ignore unavailable storage
      }
    };

    const restoreNativeSession = async (): Promise<Session | null> => {
      const stored = readNativeStoredSession();
      if (!stored) {
        return null;
      }

      try {
        const { data, error } = await supabase.auth.setSession(stored);
        if (error || !data.session) {
          persistNativeSession(null);
          return null;
        }

        persistNativeSession(data.session);
        return data.session as Session;
      } catch {
        persistNativeSession(null);
        return null;
      }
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
      persistNativeSession(session);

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
      const session = sessionOverride ?? (await supabase.auth.getSession()).data.session ?? await restoreNativeSession();
      applySessionState(session);
      if (session?.user) {
        void refreshClaims(session);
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
        applySessionState(session);
        authBootstrapReady.value = true;
        serviceUnavailable.value = false;
        if (session?.user) {
          void refreshClaims(session);
        }
      } else if (event === 'SIGNED_OUT') {
        persistNativeSession(null);
        currentSession.value = null;
        currentUser.value = null;
        authBootstrapReady.value = true;
        serviceUnavailable.value = false;
      }
    });
  });
});
