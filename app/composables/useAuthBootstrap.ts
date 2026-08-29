export function useAuthBootstrap() {
  const ready = useState<boolean>('supabase.auth.bootstrap-ready', () => false);
  const resolving = useState<boolean>('supabase.auth.resolving', () => false);
  const ssrPending = useState<boolean>('supabase.auth.ssr-pending', () => false);
  const serviceUnavailable = useState<boolean>('supabase.auth.service-unavailable', () => false);

  return {
    ready,
    resolving,
    ssrPending,
    serviceUnavailable
  };
}
