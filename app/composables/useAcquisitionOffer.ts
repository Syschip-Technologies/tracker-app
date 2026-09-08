export function useAcquisitionOffer() {
  const api = useAppApi();
  const user = useSupabaseUser();
  const open = useState('billing_acquisition_offer_open', () => false);
  const checkedRoute = useState<string | null>('billing_acquisition_checked_route', () => null);
  const ownerUserId = useState<string | null>('billing_acquisition_owner_user_id', () => null);
  const currentUserId = () => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  };
  const resetForOwner = (userId: string | null) => {
    open.value = false;
    checkedRoute.value = null;
    ownerUserId.value = userId;
  };
  if (ownerUserId.value !== currentUserId()) resetForOwner(currentUserId());
  if (import.meta.client) {
    watch(() => currentUserId(), (userId) => {
      if (ownerUserId.value !== userId) resetForOwner(userId);
    });
  }
  async function check(routeKey: string) {
    const expectedUserId = currentUserId();
    if (!import.meta.client || !expectedUserId || ownerUserId.value !== expectedUserId || checkedRoute.value === routeKey) return;
    checkedRoute.value = routeKey;
    try {
      const result = await api.fetchApi<{ show: boolean }>('/api/billing/offers/claim', { method: 'POST' });
      if (currentUserId() === expectedUserId && ownerUserId.value === expectedUserId && result.show) open.value = true;
    } catch { /* Acquisition must never interrupt the primary app. */ }
  }
  async function dismiss() {
    const expectedUserId = ownerUserId.value;
    open.value = false;
    if (!expectedUserId || currentUserId() !== expectedUserId) return;
    await api.fetchApi('/api/billing/offers/dismiss', { method: 'POST' }).catch(() => undefined);
  }
  return { open, check, dismiss };
}
