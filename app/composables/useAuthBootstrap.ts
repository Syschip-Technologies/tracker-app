export function useAuthBootstrap() {
  const ready = useState<boolean>('supabase.auth.bootstrap-ready', () => false);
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
    serviceUnavailable,
    waitUntilReady
  };
}
