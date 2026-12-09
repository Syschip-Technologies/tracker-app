import type { PurchasesPackage } from '@revenuecat/purchases-capacitor';
import type { BillingCadence } from '~~/lib/domain/billing';
import type { BillingOffer } from '~~/lib/domain/billingClient';

export type PurchaseChannel = 'web' | 'apple' | 'google';
export type NativeChannel = Exclude<PurchaseChannel, 'web'>;
export type BillingProductCatalog = Record<BillingCadence, string>;
type Catalog = BillingProductCatalog;
type OfferPolicy = { hasUsedTrial: boolean };
const duration = (count: number, unit: string) => `${count} ${unit.toLowerCase()}${count === 1 ? '' : 's'}`;

export function visibleTrialPeriod<T>(hasUsedTrial: boolean, period: T | null | undefined): T | null {
  return hasUsedTrial ? null : period ?? null;
}

/** Native store purchases through RevenueCat (Apple/Google). Web checkout is server-driven
 * (Razorpay via `/api/billing/web/*`) and never uses this adapter. One adapter per Nuxt app,
 * lazy-loaded only after an authenticated user action. */
export function createBillingSdk() {
  let channel: NativeChannel | null = null;
  let nativeListener: string | null = null;
  let packages: Partial<Record<BillingCadence, PurchasesPackage>> = {};

  async function reset() {
    packages = {};
    if (channel) {
      const { Purchases } = await import('@revenuecat/purchases-capacitor');
      if (nativeListener) {
        await Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: nativeListener });
        nativeListener = null;
      }
      if ((await Purchases.isConfigured()).isConfigured) await Purchases.logOut();
    }
    channel = null;
  }

  async function configure(next: NativeChannel, apiKey: string, appUserId: string, onUpdate: () => void) {
    if (!apiKey) throw new Error('Purchases are not configured for this platform.');
    if (channel && channel !== next) await reset();
    channel = next;
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    if (!(await Purchases.isConfigured()).isConfigured) await Purchases.configure({ apiKey, appUserID: appUserId });
    else if ((await Purchases.getAppUserID()).appUserID !== appUserId) await Purchases.logIn({ appUserID: appUserId });
    if (nativeListener) await Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: nativeListener });
    nativeListener = await Purchases.addCustomerInfoUpdateListener(onUpdate);
  }

  async function loadOffers(catalog: Catalog, policy: OfferPolicy): Promise<BillingOffer[]> {
    packages = {};
    const offers: BillingOffer[] = [];
    const { Purchases, INTRO_ELIGIBILITY_STATUS } = await import('@revenuecat/purchases-capacitor');
    const offering = (await Purchases.getOfferings()).current;
    if (!offering) throw new Error('Store subscription prices are unavailable. Try again.');
    const eligibility = channel === 'apple'
      ? await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: Object.values(catalog) }) : {};
    for (const cadence of ['annual', 'monthly'] as const) {
      const pkg = offering.availablePackages.find((candidate) => {
        const product = candidate.product;
        const identifier = channel === 'google' ? product.defaultOption?.storeProductId : product.identifier;
        return identifier === catalog[cadence];
      });
      if (!pkg) continue;
      const product = pkg.product;
      const identifier = channel === 'google' ? product.defaultOption?.storeProductId : product.identifier;
      if (identifier !== catalog[cadence] || product.subscriptionPeriod !== (cadence === 'annual' ? 'P1Y' : 'P1M')) continue;
      let trial: string | null = null;
      if (channel === 'apple' && eligibility[product.identifier]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
        && product.introPrice?.price === 0) {
        trial = visibleTrialPeriod(policy.hasUsedTrial,
          duration(product.introPrice.periodNumberOfUnits * product.introPrice.cycles, product.introPrice.periodUnit));
      }
      const freePeriod = product.defaultOption?.freePhase?.billingPeriod;
      if (channel === 'google' && freePeriod) {
        trial = visibleTrialPeriod(policy.hasUsedTrial, duration(freePeriod.value, freePeriod.unit));
      }
      packages[cadence] = pkg;
      offers.push({ cadence, productId: identifier, offeringId: offering.identifier,
        price: product.priceString, currency: product.currencyCode, amount: product.price, trial });
    }
    if (!offers.length) throw new Error('No configured subscription packages are available. Try again later.');
    return offers;
  }

  async function purchase(cadence: BillingCadence) {
    const pkg = packages[cadence];
    if (!pkg) throw new Error('Reload subscription prices before purchasing.');
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.purchasePackage({ aPackage: pkg });
  }

  async function restore() {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.restorePurchases();
  }

  return { configure, loadOffers, purchase, restore, reset };
}
