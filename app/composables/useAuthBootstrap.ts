export function useAuthBootstrap() {
  const ready = useState<boolean>('supabase.auth.bootstrap-ready', () => false);
  const resolving = useState<boolean>('supabase.auth.resolving', () => false);
  const ssrPending = useState<boolean>('supabase.auth.ssr-pending', () => false);
  const serviceUnavailable = useState<boolean>('supabase.auth.service-unavailable', () => false);

  const waitUntilReady = () => {
    if (ready.value) return Promise.resolve();
    return new Promise<void>(resolve => {
      const stop = watch(ready, value => {
        if (!value) return;
        stop();
        resolve();
      });
    });
  };

  return {
    ready,
    resolving,
    ssrPending,
    serviceUnavailable,
    waitUntilReady
  };
}
