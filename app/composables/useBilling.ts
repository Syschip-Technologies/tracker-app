import { computed } from 'vue';
import { useAppApi } from './useAppApi';
import { isCapacitorNativeRuntime } from '~~/app/utils/capacitorRuntime';
import type { BillingStatusResponse, BillingCadence } from '~~/lib/domain/billing';

export function useBilling() {
  const api = useAppApi();
  const config = useRuntimeConfig();

  const status = useState<BillingStatusResponse | null>('billing_status', () => null);
  const isLoading = useState<boolean>('billing_loading', () => false);
  const isPurchasing = useState<boolean>('billing_purchasing', () => false);
  const isRestoring = useState<boolean>('billing_restoring', () => false);
  const error = useState<string | null>('billing_error', () => null);

  const isPro = computed(() => Boolean(status.value?.isPro));
  const usage = computed(() => status.value?.usage ?? null);
  const capabilities = computed(() => status.value?.capabilities ?? null);

  async function fetchStatus(forceRefresh = false) {
    isLoading.value = true;
    error.value = null;
    try {
      const endpoint = forceRefresh ? '/api/billing/refresh' : '/api/billing/status';
      const result = await api.fetchApi<BillingStatusResponse>(endpoint, {
        method: forceRefresh ? 'POST' : 'GET'
      });
      status.value = result;
      return result;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to load billing status';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function initSdk(appUserId: string) {
    if (!import.meta.client) return;

    if (isCapacitorNativeRuntime()) {
      try {
        const { Purchases } = await import('@revenuecat/purchases-capacitor');
        const apiKey = (config.public as Record<string, any>).billing?.revenueCatPublicKey || '';
        if (apiKey) {
          await Purchases.configure({ apiKey, appUserID: appUserId });
        }
      } catch (err) {
        console.warn('[billing] native SDK configuration failed:', err);
      }
    } else {
      try {
        const { Purchases } = await import('@revenuecat/purchases-js');
        const apiKey = (config.public as Record<string, any>).billing?.revenueCatPublicKey || '';
        if (apiKey) {
          Purchases.configure(apiKey, appUserId);
        }
      } catch (err) {
        console.warn('[billing] web SDK configuration failed:', err);
      }
    }
  }

  async function purchase(cadence: BillingCadence = 'annual') {
    isPurchasing.value = true;
    error.value = null;

    try {
      // 1. Get authenticated customer appUserId
      const customer = await api.fetchApi<{ appUserId: string }>('/api/billing/customer');
      await initSdk(customer.appUserId);

      if (isCapacitorNativeRuntime()) {
        const { Purchases } = await import('@revenuecat/purchases-capacitor');
        const offerings = await Purchases.getOfferings();
        const currentOffering = offerings.current;
        if (!currentOffering) {
          throw new Error('No subscription offerings currently available');
        }

        const pkg = cadence === 'annual'
          ? (currentOffering.annual || currentOffering.availablePackages[0])
          : (currentOffering.monthly || currentOffering.availablePackages[0]);

        if (!pkg) {
          throw new Error(`Package for ${cadence} subscription not found`);
        }

        await Purchases.purchasePackage({ aPackage: pkg });
      } else {
        const { Purchases } = await import('@revenuecat/purchases-js');
        const offerings = await Purchases.getSharedInstance().getOfferings();
        const currentOffering = offerings.current;
        if (!currentOffering) {
          throw new Error('No subscription offerings currently available');
        }

        const pkg = cadence === 'annual'
          ? (currentOffering.annual || currentOffering.availablePackages[0])
          : (currentOffering.monthly || currentOffering.availablePackages[0]);

        if (!pkg) {
          throw new Error(`Package for ${cadence} subscription not found`);
        }

        await Purchases.getSharedInstance().purchasePackage(pkg);
      }

      // 2. Reconcile with server
      await fetchStatus(true);
      return status.value;
    } catch (err: any) {
      // Check if user cancelled
      if (err?.userCancelled || err?.code === '1' || /cancel/i.test(err?.message || '')) {
        // User cancelled, do not treat as fatal error
        return null;
      }
      error.value = err?.message || 'Purchase could not be completed';
      throw err;
    } finally {
      isPurchasing.value = false;
    }
  }

  async function restorePurchases() {
    isRestoring.value = true;
    error.value = null;

    try {
      if (isCapacitorNativeRuntime()) {
        const { Purchases } = await import('@revenuecat/purchases-capacitor');
        await Purchases.restorePurchases();
      }
      // Reconcile server
      await fetchStatus(true);
      return status.value;
    } catch (err: any) {
      error.value = err?.message || 'Failed to restore purchases';
      throw err;
    } finally {
      isRestoring.value = false;
    }
  }

  function resetBillingState() {
    status.value = null;
    isLoading.value = false;
    isPurchasing.value = false;
    isRestoring.value = false;
    error.value = null;
  }

  return {
    status,
    isLoading,
    isPurchasing,
    isRestoring,
    error,
    isPro,
    usage,
    capabilities,
    fetchStatus,
    purchase,
    restorePurchases,
    resetBillingState
  };
}
