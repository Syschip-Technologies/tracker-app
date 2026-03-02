export function useAuthBootstrap() {
  const ready = useState<boolean>('supabase.auth.bootstrap-ready', () => false);
  const serviceUnavailable = useState<boolean>('supabase.auth.service-unavailable', () => false);

  return {
    ready,
    serviceUnavailable
  };
}
