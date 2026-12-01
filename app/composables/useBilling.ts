import { computed, watch } from 'vue';
import { useAppApi } from './useAppApi';
import { getCapacitorNativePlatform, isCapacitorNativeRuntime } from '~~/app/utils/capacitorRuntime';
import { createBillingSdk, type PurchaseChannel } from '~~/app/utils/billingSdk';
import { createBillingSession, billingPurchaseFailure, type BillingOffer } from '~~/lib/domain/billingClient';
import { isPurchasableAccess, type BillingStatusResponse, type BillingCadence } from '~~/lib/domain/billing';
import { formatWebMoney, type WebBillingHistoryItem, type WebCheckoutStart, type WebCurrencyCode, type WebOffersResponse, type WebSubscriptionSummary } from '~~/lib/domain/webBilling';

type BillingStatusRequest = { forceRefresh: boolean; pending: boolean; promise: Promise<BillingStatusResponse> };
type BillingRuntime = {
  session: ReturnType<typeof createBillingSession>;
  sdk: ReturnType<typeof createBillingSdk>;
  watching: boolean;
  statusRequest?: BillingStatusRequest;
  /** The catalog load in flight (resolves to its failure message, or null); a paywall opening during a
   * background prefetch joins it instead of being dropped. */
  offersLoad?: Promise<string | null>;
  /** The account whose prices were already prefetched: one background attempt per account. */
  offersPrefetchedFor?: string;
};

interface WebCheckoutDetails { billingState: string | null; phone: string; phoneCountry: string | null; contact: string | null }

export function useBilling() {
  const api = useAppApi();
  const config = useRuntimeConfig();
  const user = useSupabaseUser();
  const analytics = useAnalytics();
  const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & {
    billingRuntime?: BillingRuntime;
    limitRuntime?: { onFree?: unknown; onUnlocked?: unknown; request?: unknown; handoff?: unknown };
  };
  const runtime: BillingRuntime = app.billingRuntime ??= { session: createBillingSession(), sdk: createBillingSdk(), watching: false };
  const status = useState<BillingStatusResponse | null>('billing_status', () => null);
  const isLoading = useState('billing_loading', () => false);
  const isPurchasing = useState('billing_purchasing', () => false);
  const isRestoring = useState('billing_restoring', () => false);
  const isCatalogLoading = useState('billing_catalog_loading', () => false);
  const pendingPurchase = useState('billing_pending_purchase', () => false);
  /** The latest status read failed (the last known plan is still shown); cleared by the next success. */
  const statusReadFailed = useState('billing_status_read_failed', () => false);
  const error = useState<string | null>('billing_error', () => null);
  const offers = useState<BillingOffer[]>('billing_offers', () => []);
  const webOffers = useState<WebOffersResponse | null>('billing_web_offers', () => null);
  const webCurrency = useState<WebCurrencyCode | null>('billing_web_currency', () => null);
  // phone: as typed (local part); phoneCountry: the picker's choice (null = the visitor's country);
  // contact: the validated number the paywall hands checkout, null when the offer needs none.
  const webDetails = useState<WebCheckoutDetails>('billing_web_details', () => ({ billingState: null, phone: '', phoneCountry: null, contact: null }));
  const webSubscription = useState<WebSubscriptionSummary | null>('billing_web_subscription', () => null);
  const webReturnPending = useState('billing_web_return_pending', () => false);
  const webHistory = useState<WebBillingHistoryItem[]>('billing_web_history', () => []);
  const channel: PurchaseChannel = isCapacitorNativeRuntime()
    ? getCapacitorNativePlatform() === 'ios' ? 'apple' : 'google' : 'web';
  const isPro = computed(() => Boolean(status.value?.isPro));
  const busy = computed(() => isPurchasing.value || isRestoring.value || isCatalogLoading.value);
  // A web subscriber whose renewal keeps failing (grace) may subscribe again with a new payment
  // method; the server ends the failing mandate before opening the new checkout.
  const canReplaceWebMandate = computed(() => channel === 'web' && webSubscription.value?.state === 'grace'
    && webSubscription.value.canReplace === true);
  const canPurchase = computed(() => (isPurchasableAccess(status.value?.accessStatus) || canReplaceWebMandate.value)
    && Boolean(status.value?.purchaseChannels[channel].enabled) && !pendingPurchase.value && !busy.value);

  const currentUserId = () => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  };

  function resetBillingState() {
    runtime.statusRequest = undefined;
    runtime.offersLoad = undefined;
    runtime.offersPrefetchedFor = undefined;
    status.value = null;
    offers.value = [];
    webOffers.value = null;
    webCurrency.value = null;
    webDetails.value = { billingState: null, phone: '', phoneCountry: null, contact: null };
    webSubscription.value = null;
    webHistory.value = [];
    isLoading.value = false;
    isPurchasing.value = false;
    isRestoring.value = false;
    isCatalogLoading.value = false;
    pendingPurchase.value = false;
    statusReadFailed.value = false;
    error.value = null;
    useState<null>('billing_limit_stage', () => null).value = null;
    useState<null>('billing_limit_context', () => null).value = null;
    if (app.limitRuntime) {
      app.limitRuntime.onFree = undefined;
      app.limitRuntime.onUnlocked = undefined;
      app.limitRuntime.request = undefined;
      app.limitRuntime.handoff = undefined;
    }
  }

  function syncOwner() {
    if (runtime.session.setOwner(currentUserId())) {
      resetBillingState();
      // Do not change the SDK identity while an old account's store sheet is open.
      void runtime.session.serial(() => runtime.sdk.reset()).catch(() => undefined);
    }
  }
  syncOwner();
  if (import.meta.client && !runtime.watching) {
    runtime.watching = true;
    app.runWithContext(() => watch(currentUserId, syncOwner, { flush: 'sync' }));
  }
  const guard = () => { syncOwner(); return runtime.session.capture(); };

  /** A status check someone asked for (Check purchases again, Try again): its failure is reported, including when it
   * joined a background read already in flight. Background reads stay quiet (fetchStatus). */
  function recheckStatus(forceRefresh = true) {
    const current = guard();
    return fetchStatus(forceRefresh).catch((cause) => {
      try { current(); error.value = 'Purchases could not be verified. Check your connection and retry.'; } catch { /* account changed */ }
      throw cause;
    });
  }

  async function fetchStatus(forceRefresh = false, timeoutMs = 10_000) {
    const current = guard();
    const pending = runtime.statusRequest;
    if (pending?.pending && (!forceRefresh || pending.forceRefresh)) return pending.promise;
    isLoading.value = true;
    const promise: Promise<BillingStatusResponse> = Promise.resolve().then(async () => {
      try {
        current();
        const result = await api.fetchApi<BillingStatusResponse>(forceRefresh ? '/api/billing/refresh' : '/api/billing/status', {
          method: forceRefresh ? 'POST' : 'GET', signal: AbortSignal.timeout(timeoutMs)
        });
        current();
        // A purchase refresh supersedes an older status read, including its
        // callers: neither stale Free data nor a stale error may reopen a gate.
        if (runtime.statusRequest !== request) {
          if (!runtime.statusRequest) throw new Error('Billing status was reset. Retry for the current account.');
          return runtime.statusRequest.promise;
        }
        status.value = result;
        error.value = null;
        statusReadFailed.value = false;
        if (result.isPro) pendingPurchase.value = false;
        return result;
      } catch (cause) {
        current();
        if (runtime.statusRequest !== request) {
          if (runtime.statusRequest) return runtime.statusRequest.promise;
          throw cause;
        }
        // Reads report nothing themselves: when the connection drops the last known plan stays and nothing turns
        // red. `statusReadFailed` lets Plan offer a quiet retry; recheckStatus reports for a check someone asked for.
        statusReadFailed.value = true;
        throw cause;
      } finally {
        request.pending = false;
        try {
          current();
          if (runtime.statusRequest === request) isLoading.value = false;
        } catch { /* old account */ }
      }
    });
    const request: BillingStatusRequest = { forceRefresh, pending: true, promise };
    runtime.statusRequest = request;
    return promise;
  }

  async function configureSdk(current: () => void) {
    current();
    const customer = await api.fetchApi<{
      appUserId: string;
      hasUsedTrial: boolean;
      products: Record<PurchaseChannel, Record<BillingCadence, string>>;
    }>('/api/billing/customer');
    current();
    if (channel === 'web') throw new Error('Web checkout does not use the store SDK.');
    const keys = config.public.billing;
    const apiKey = channel === 'apple' ? keys.revenueCatIosKey : keys.revenueCatAndroidKey;
    await runtime.sdk.configure(channel, apiKey, customer.appUserId, () => {
      try { current(); void fetchStatus(true).catch(() => undefined); } catch { /* old listener */ }
    });
    current();
    return customer;
  }

  const formatWebPrice = formatWebMoney;

  function applyWebCurrency(currency: WebCurrencyCode) {
    webCurrency.value = currency;
    offers.value = (webOffers.value?.offers ?? []).filter(offer => offer.currency === currency).map(offer => ({
      cadence: offer.cadence, productId: `web_${offer.cadence}`, offeringId: 'web', currency,
      price: formatWebPrice(offer.amountMinor, currency), amount: offer.amountMinor / 100, trial: null
    }));
  }

  async function loadWebSubscription() {
    if (channel !== 'web') return null;
    const current = guard();
    const result = await api.fetchApi<{ subscription: WebSubscriptionSummary | null }>('/api/billing/web/subscription');
    current();
    webSubscription.value = result.subscription;
    return result.subscription;
  }

  async function loadWebHistory() {
    if (channel !== 'web') return [];
    const current = guard();
    const result = await api.fetchApi<{ payments: WebBillingHistoryItem[] }>('/api/billing/web/history');
    current();
    webHistory.value = result.payments;
    return result.payments;
  }

  async function cancelWebSubscription() {
    const current = guard();
    error.value = null;
    try {
      await api.fetchApi('/api/billing/web/cancel', { method: 'POST' });
      current();
      await Promise.all([loadWebSubscription(), fetchStatus(true).catch(() => undefined)]);
    } catch (cause) {
      current();
      error.value = (cause as { data?: { statusMessage?: string } })?.data?.statusMessage
        ?? 'Renewal could not be stopped. Check your connection and try again.';
    }
  }

  /** After a hosted checkout redirect returns (Cashfree): poll verified status without allowing a second charge. */
  async function confirmWebReturn() {
    if (!import.meta.client || channel !== 'web') return;
    const current = guard();
    webReturnPending.value = true;
    try {
      await reconcilePurchase(current).catch(() => undefined);
      await loadWebSubscription().catch(() => undefined);
    } finally {
      webReturnPending.value = false;
    }
  }

  /** `quiet` (background prefetch): a failure leaves `error` alone; a paywall that opens meanwhile joins the
   * same load and reports it. */
  async function loadOffers({ quiet = false }: { quiet?: boolean } = {}) {
    if (!import.meta.client) return;
    const current = guard();
    const inFlight = runtime.offersLoad;
    if (inFlight) {
      if (quiet) return;
      const failure = await inFlight;
      current();
      if (failure && !offers.value.length) error.value = failure;
      return;
    }
    if (busy.value) return;
    isCatalogLoading.value = true;
    if (!quiet) error.value = null;
    const load = (async (): Promise<string | null> => {
      try {
        await runtime.session.serial(async () => {
          current();
          const latest = await fetchStatus();
          current();
          if (!latest.purchaseChannels[channel].enabled) throw new Error('Subscriptions are not available on this platform yet. Your history remains available.');
          if (channel === 'web') {
            webOffers.value = await api.fetchApi<WebOffersResponse>('/api/billing/web/offers');
            current();
            // Prefill the number this account used last time (never over one typed this session).
            if (!webDetails.value.phone && webOffers.value.savedPhone) webDetails.value.phone = webOffers.value.savedPhone;
            const offered = webOffers.value.currencies ?? ['USD'];
            applyWebCurrency(webCurrency.value && offered.includes(webCurrency.value) ? webCurrency.value : webOffers.value.suggestedCurrency);
            return;
          }
          const customer = await configureSdk(current);
          const loaded = await runtime.sdk.loadOffers(customer.products[channel], { hasUsedTrial: customer.hasUsedTrial });
          current();
          offers.value = loaded;
        });
        return null;
      } catch (cause) {
        current();
        offers.value = [];
        return cause instanceof Error ? cause.message : 'Subscription prices could not load. Try again.';
      } finally {
        try { current(); isCatalogLoading.value = false; } catch { /* old account */ }
      }
    })();
    runtime.offersLoad = load;
    try {
      const failure = await load;
      current();
      if (failure && !quiet) error.value = failure;
    } finally {
      if (runtime.offersLoad === load) runtime.offersLoad = undefined;
    }
  }

  /** Loads prices before Pro details opens (store SDK setup and product queries take seconds on a phone),
   * once per account while it can buy; the paywall refreshes them again on open without a skeleton. */
  function prefetchOffers() {
    const latest = status.value;
    if (!import.meta.client || offers.value.length || busy.value || !latest) return;
    if (!isPurchasableAccess(latest.accessStatus) || !latest.purchaseChannels[channel].enabled) return;
    // Once per account: loading refreshes the status this is triggered from, so a fast failure would
    // otherwise retry every few seconds. Opening Pro details (or its Retry) still loads in the foreground.
    const owner = currentUserId();
    if (!owner || runtime.offersPrefetchedFor === owner) return;
    runtime.offersPrefetchedFor = owner;
    void loadOffers({ quiet: true }).catch(() => undefined);
  }

  async function reconcilePurchase(current: () => void) {
    pendingPurchase.value = true;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      current();
      try {
        const result = await fetchStatus(true, Math.max(1, Math.min(10_000, deadline - Date.now())));
        current();
        if (result.isPro) return result;
      } catch { current(); }
      if (Date.now() + 3_000 >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    current();
    error.value = 'Purchase received. Access is still syncing; use Refresh purchases to retry. Do not purchase again.';
    return status.value;
  }

  async function transact(cadence?: BillingCadence) {
    if (!import.meta.client || busy.value) return null;
    if (cadence && (!canPurchase.value || !offers.value.some((offer) => offer.cadence === cadence))) return null;
    const current = guard();
    const loading = cadence ? isPurchasing : isRestoring;
    loading.value = true;
    error.value = null;
    let submitted = false;
    try {
      return await runtime.session.serial(async () => {
        current();
        if (channel === 'web') return await transactWeb(current, cadence, () => { submitted = true; });
        await configureSdk(current);
        current();
        if (cadence) {
          const latest = await fetchStatus(true);
          current();
          if (!isPurchasableAccess(latest.accessStatus)) return latest;
          const offer = offers.value.find((item) => item.cadence === cadence);
          analytics.capture('purchase_started', { platform: channel, cadence, product_id: offer?.productId,
            offering_id: offer?.offeringId, eligible_trial: Boolean(offer?.trial) });
          submitted = true;
          pendingPurchase.value = true;
          await runtime.sdk.purchase(cadence);
        } else await runtime.sdk.restore();
        current();
        if (!cadence) {
          const restored = await fetchStatus(true);
          current();
          if (!restored.isPro) error.value = 'No active purchase is verified for this account. If it belongs to another All My Days account, sign in there or contact support; do not buy again.';
          else analytics.capture('purchase_restored', { platform: channel, provider: restored.source, cadence: restored.cadence });
          return restored;
        }
        return await reconcilePurchase(current);
      });
    } catch (cause) {
      current();
      if (channel === 'web') {
        // Nothing is charged before the provider's checkout opens; a failed start is safe to retry.
        pendingPurchase.value = false;
        error.value = (cause as { data?: { statusMessage?: string } })?.data?.statusMessage
          ?? (cause instanceof Error ? cause.message : 'Checkout could not start. Try again.');
        analytics.capture('purchase_failed', { platform: channel, cadence: cadence ?? null, reason: 'failed' });
        return null;
      }
      const kind = billingPurchaseFailure(cause);
      if (kind === 'cancelled') { pendingPurchase.value = false; return null; }
      if (kind === 'pending') {
        pendingPurchase.value = true;
        error.value = 'Payment is pending approval. No additional purchase is needed. Refresh purchases after approval.';
        analytics.capture('purchase_pending', { platform: channel, cadence: cadence ?? null });
        return null;
      }
      error.value = kind === 'account_mismatch'
        ? 'This purchase belongs to another All My Days account. Sign in to the original account or contact support; do not buy again.'
        : 'The purchase could not be completed. Check your connection and refresh purchases before trying again.';
      if (kind === 'account_mismatch') pendingPurchase.value = false;
      else if (submitted) error.value = 'The store outcome is not confirmed. Refresh purchases before attempting another charge; contact support if it remains unresolved.';
      analytics.capture('purchase_failed', { platform: channel, cadence: cadence ?? null, reason: kind });
      throw cause;
    } finally {
      try { current(); loading.value = false; } catch { /* old account */ }
    }
  }

  async function transactWeb(current: () => void, cadence: BillingCadence | undefined, markSubmitted: () => void) {
    if (!cadence) {
      const restored = await fetchStatus(true);
      current();
      if (!restored.isPro) error.value = 'No active purchase is verified for this account yet. If you just paid, wait a minute and refresh; do not pay again.';
      return restored;
    }
    const latest = await fetchStatus(true);
    current();
    if (!isPurchasableAccess(latest.accessStatus) && !canReplaceWebMandate.value) return latest;
    const currency = webCurrency.value ?? 'USD';
    const suggested = webOffers.value?.suggestedCountry ?? null;
    const offer = offers.value.find((item) => item.cadence === cadence);
    analytics.capture('purchase_started', { platform: channel, cadence, product_id: offer?.productId, offering_id: 'web', eligible_trial: false });
    const checkout = await api.fetchApi<WebCheckoutStart>('/api/billing/web/checkout', {
      method: 'POST',
      body: {
        cadence, currency,
        billingCountry: currency === 'INR' ? 'IN' : suggested && suggested !== 'IN' ? suggested : 'ZZ',
        billingState: currency === 'INR' ? webDetails.value.billingState : null,
        phone: webDetails.value.contact
      }
    });
    current();
    markSubmitted();
    pendingPurchase.value = true;
    if (checkout.provider === 'razorpay') {
      const { openRazorpaySubscriptionCheckout } = await import('~~/app/utils/razorpayCheckout');
      const outcome = await openRazorpaySubscriptionCheckout({
        keyId: checkout.keyId, providerSubscriptionId: checkout.providerSubscriptionId, prefill: checkout.prefill,
        description: `Pro, billed ${cadence === 'annual' ? 'yearly' : 'monthly'}`
      });
      current();
      if (outcome.status === 'dismissed') {
        // Nothing was paid; the open attempt is resumed on the next try or expires on its own.
        pendingPurchase.value = false;
        await loadWebSubscription().catch(() => undefined);
        return null;
      }
      // UX only: the server verifies the signature and syncs now; webhooks and the scheduler
      // confirm the payment even if this call fails.
      await api.fetchApi('/api/billing/web/confirm', {
        method: 'POST', body: { subscriptionId: checkout.subscriptionId, paymentId: outcome.paymentId, signature: outcome.signature }
      }).catch(() => undefined);
      current();
      const result = await reconcilePurchase(current);
      await loadWebSubscription().catch(() => undefined);
      return result;
    }
    const { openCashfreeSubscriptionCheckout } = await import('~~/app/utils/cashfreeCheckout');
    await openCashfreeSubscriptionCheckout(checkout.sessionId, checkout.mode);
    return null;
  }

  async function manageSubscription(source: PurchaseChannel) {
    const current = guard();
    error.value = null;
    if (!status.value?.subscriptions.some((subscription) => subscription.source === source)) return;
    if (source !== channel) {
      error.value = source === 'web' ? 'This subscription was purchased on the website and is managed there.'
        : `This subscription is managed through ${source === 'apple' ? 'Apple subscription settings' : 'Google Play subscriptions'}. Use that source to change or cancel it.`;
      return;
    }
    try {
      if (source === 'web') return;
      // Google's per-subscription link (product id and package) opens that subscription in the Play Store app.
      const productId = status.value.subscriptions.find((subscription) => subscription.source === source)?.productId?.split(':')[0];
      const packageName = source === 'google' ? (await (await import('@capacitor/app')).App.getInfo()).id : null;
      const url = source === 'apple' ? 'https://apps.apple.com/account/subscriptions'
        : productId && packageName
          ? `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(productId)}&package=${encodeURIComponent(packageName)}`
          : 'https://play.google.com/store/account/subscriptions';
      current();
      // A cancel or plan change made in the store must show on return, not after the app's 5-minute access recheck.
      const refreshOnReturn = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', refreshOnReturn);
        try { current(); void fetchStatus(true).catch(() => undefined); } catch { /* account changed */ }
      };
      document.addEventListener('visibilitychange', refreshOnReturn);
      // Android: the native plugin targets the Play Store app (an implicit link can open a browser); builds without
      // it, and iOS, navigate instead: Capacitor hands outside URLs to the system (iOS opens the App Store app).
      if (source === 'google') {
        const { openPlayStoreLink } = await import('~/composables/useNativeCapabilities');
        const opened = await openPlayStoreLink(url).then(() => true, () => false);
        if (opened) return;
      }
      window.location.assign(url);
    } catch (cause) {
      current();
      error.value = cause instanceof Error ? cause.message : 'Open the subscription settings for the purchasing source.';
    }
  }

  return { status, isLoading, isPurchasing, isRestoring, isCatalogLoading, pendingPurchase, error, offers, canPurchase, channel,
    isPro, usage: computed(() => status.value?.usage ?? null), capabilities: computed(() => status.value?.capabilities ?? null),
    fetchStatus, recheckStatus, statusReadFailed, loadOffers: () => loadOffers(), prefetchOffers, purchase: (cadence: BillingCadence = 'annual') => transact(cadence),
    restorePurchases: () => transact(), manageSubscription, resetBillingState,
    webOffers, webCurrency, webDetails, webSubscription, webReturnPending, webHistory, loadWebHistory, applyWebCurrency, canReplaceWebMandate, loadWebSubscription, cancelWebSubscription, confirmWebReturn };
}
