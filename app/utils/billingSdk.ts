import type { PurchasesPackage } from '@revenuecat/purchases-capacitor';
import type { Package } from '@revenuecat/purchases-js';
import type { BillingCadence } from '~~/lib/domain/billing';
import type { BillingOffer } from '~~/lib/domain/billingClient';

export type PurchaseChannel = 'paddle' | 'apple' | 'google';
export type BillingProductCatalog = Record<BillingCadence, string>;
type Catalog = BillingProductCatalog;
type OfferPolicy = { hasUsedTrial: boolean; returningPaddleCatalog: Catalog };
const duration = (count: number, unit: string) => `${count} ${unit.toLowerCase()}${count === 1 ? '' : 's'}`;

export function resolvePaddleOfferCatalog(catalog: Catalog, policy: OfferPolicy) {
  if (!policy.hasUsedTrial) return catalog;
  if (!policy.returningPaddleCatalog.monthly || !policy.returningPaddleCatalog.annual) {
    throw new Error('Returning-customer subscription prices are not configured. Contact support before purchasing again.');
  }
  return policy.returningPaddleCatalog;
}

export function visibleTrialPeriod<T>(hasUsedTrial: boolean, period: T | null | undefined): T | null {
  return hasUsedTrial ? null : period ?? null;
}

/** One adapter per Nuxt app, lazy-loaded only after an authenticated user action. */
export function createBillingSdk() {
  let channel: PurchaseChannel | null = null;
  let nativeListener: string | null = null;
  let packages: Partial<Record<BillingCadence, Package | PurchasesPackage>> = {};

  async function reset() {
    packages = {};
    if (channel === 'paddle') {
      const { Purchases } = await import('@revenuecat/purchases-js');
      if (Purchases.isConfigured()) Purchases.getSharedInstance().close();
    } else if (channel) {
      const { Purchases } = await import('@revenuecat/purchases-capacitor');
      if (nativeListener) {
        await Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: nativeListener });
        nativeListener = null;
      }
      if ((await Purchases.isConfigured()).isConfigured) await Purchases.logOut();
    }
    channel = null;
  }

  async function configure(next: PurchaseChannel, apiKey: string, appUserId: string, onUpdate: () => void) {
    if (!apiKey) throw new Error('Purchases are not configured for this platform.');
    if (channel && channel !== next) await reset();
    channel = next;
    if (next === 'paddle') {
      const { Purchases } = await import('@revenuecat/purchases-js');
      if (!Purchases.isConfigured()) Purchases.configure({ apiKey, appUserId });
      else if (Purchases.getSharedInstance().getAppUserId() !== appUserId) await Purchases.getSharedInstance().changeUser(appUserId);
    } else {
      const { Purchases } = await import('@revenuecat/purchases-capacitor');
      if (!(await Purchases.isConfigured()).isConfigured) await Purchases.configure({ apiKey, appUserID: appUserId });
      else if ((await Purchases.getAppUserID()).appUserID !== appUserId) await Purchases.logIn({ appUserID: appUserId });
      if (nativeListener) await Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: nativeListener });
      nativeListener = await Purchases.addCustomerInfoUpdateListener(onUpdate);
    }
  }

  async function loadOffers(catalog: Catalog, policy: OfferPolicy): Promise<BillingOffer[]> {
    packages = {};
    const offers: BillingOffer[] = [];
    if (channel === 'paddle') {
      const { Purchases } = await import('@revenuecat/purchases-js');
      const offering = (await Purchases.getSharedInstance().getOfferings()).current;
      if (!offering) throw new Error('Subscription prices are unavailable. Try again.');
      const selectedCatalog = resolvePaddleOfferCatalog(catalog, policy);
      for (const cadence of ['annual', 'monthly'] as const) {
        const pkg = offering.availablePackages.find(candidate => candidate.webBillingProduct.identifier === selectedCatalog[cadence]);
        if (!pkg) continue;
        const product = pkg.webBillingProduct;
        if (product.normalPeriodDuration !== (cadence === 'annual' ? 'P1Y' : 'P1M')) continue;
        const trial = visibleTrialPeriod(policy.hasUsedTrial, product.freeTrialPhase?.period);
        packages[cadence] = pkg;
        offers.push({ cadence, productId: product.identifier, offeringId: offering.identifier,
          price: product.price.formattedPrice, currency: product.price.currency, amount: product.price.amountMicros / 1_000_000,
          trial: trial ? duration(trial.number, trial.unit) : null });
      }
    } else {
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
    }
    if (!offers.length) throw new Error('No configured subscription packages are available. Try again later.');
    return offers;
  }

  async function purchase(cadence: BillingCadence) {
    const pkg = packages[cadence];
    if (!pkg) throw new Error('Reload subscription prices before purchasing.');
    if (channel === 'paddle') {
      const { Purchases } = await import('@revenuecat/purchases-js');
      await Purchases.getSharedInstance().purchasePackage(pkg as Package);
    } else {
      const { Purchases } = await import('@revenuecat/purchases-capacitor');
      await Purchases.purchasePackage({ aPackage: pkg as PurchasesPackage });
    }
  }

  async function restore() {
    if (channel === 'paddle') return;
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.restorePurchases();
  }

  async function webManagementUrl() {
    const { Purchases } = await import('@revenuecat/purchases-js');
    const value = (await Purchases.getSharedInstance().getCustomerInfo()).managementURL;
    if (!value) throw new Error('Use the management link in your Paddle receipt, or contact support.');
    const url = new URL(value);
    if (url.protocol !== 'https:' || !['customer-portal.paddle.com', 'sandbox-customer-portal.paddle.com'].includes(url.hostname)) {
      throw new Error('Use the management link in your Paddle receipt, or contact support.');
    }
    return url.href;
  }
  return { configure, loadOffers, purchase, restore, reset, webManagementUrl };
}
