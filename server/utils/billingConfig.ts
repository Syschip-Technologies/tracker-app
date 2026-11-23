import { runtimeEnv } from './runtimeEnv';
import { WEB_CURRENCY_CODES, type WebCurrencyCode } from '~~/lib/domain/webBilling';

export type PurchaseChannel = 'web' | 'apple' | 'google';
export type WebCurrency = WebCurrencyCode;
export type WebProvider = 'razorpay' | 'cashfree';

export interface BillingConfig {
  enabled: boolean;
  operationsSecret: string;
  acquisitionRolloutAt: string | null;
  quotaEnforcementEnabled: boolean;
  environment: 'development' | 'staging' | 'production' | 'test';
  channels: Record<PurchaseChannel, boolean>;
  /** Provider for new web checkouts. Existing subscriptions keep the provider they were created with. */
  webProvider: WebProvider;
  revenueCat: {
    publicKeys: {
      apple: string;
      google: string;
    };
    secretKey: string;
    projectId: string;
    webhookAuthSecret: string;
    webhookSignatureSecret: string;
    /** External Source app that receives web subscriptions (External Purchases API). */
    external: {
      secretKey: string;
      appId: string;
    };
  };
  cashfree: {
    clientId: string;
    clientSecret: string;
    /** Signs subscription webhooks. Docs disagree; defaults to the client secret. */
    webhookSecret: string;
    mode: 'sandbox' | 'production';
    /** Cashfree requires customer_phone; collect it for USD unless support allows a default. */
    requirePhoneInternational: boolean;
  };
  razorpay: {
    keyId: string;
    keySecret: string;
    /** Signs webhooks (set per webhook in the Razorpay dashboard). */
    webhookSecret: string;
    /** `test` for rzp_test_ keys, `live` for rzp_live_ keys. */
    mode: 'test' | 'live';
    /** Razorpay plan per currency and cadence; each must bill exactly WEB_PRICES once per period. */
    plans: Record<WebCurrency, { monthly: string; annual: string }>;
  };
  /** T0052 Phase 1 webhook observer only; default off. Keys are PayGlocal's public PEMs (SPKI). */
  payglocal: {
    webhookObserve: boolean;
    publicKeys: { common: string; webhook: string };
  };
  reminders: {
    enabled: boolean;
  };
  catalog: {
    entitlementId: string;
    products: Record<PurchaseChannel, {
      monthly: string;
      annual: string;
    }>;
    basePricesUsd: {
      free: number;
      proMonthly: number;
      proAnnual: number;
    };
  };
}

const DEFAULT_PRODUCTS = {
  web: { monthly: 'pro_monthly', annual: 'pro_annual' },
  apple: { monthly: 'co.allmydays.pro.monthly', annual: 'co.allmydays.pro.annual' },
  google: { monthly: 'pro_subscription:monthly', annual: 'pro_subscription:annual' }
} as const;

const DEFAULT_BASE_PRICES = {
  free: 0,
  proMonthly: 7.99,
  proAnnual: 49.99
};

export function getBillingConfig(): BillingConfig {
  let runtimeConfig: Record<string, any> = {};
  try {
    // In Nuxt runtime
    runtimeConfig = useRuntimeConfig?.() ?? {};
  } catch {
    // In test or non-Nuxt execution
  }

  const billingRuntime = runtimeConfig.billing || {};
  const envValue = runtimeEnv;
  const envBoolean = (name: string, fallback = false) => {
    const value = envValue(name);
    if (value === 'true') return true;
    if (value === 'false') return false;
    return fallback;
  };
  const configuredEnvironment = envValue('NUXT_BILLING_ENVIRONMENT') || billingRuntime.environment;
  const env = process.env.NODE_ENV === 'test'
    ? 'test'
    : (configuredEnvironment || 'development') as BillingConfig['environment'];

  if (!['development', 'staging', 'production', 'test'].includes(env)) {
    throw new Error('[billing] Invalid NUXT_BILLING_ENVIRONMENT');
  }

  const publicBilling = runtimeConfig.public?.billing || {};

  const product = (channel: keyof typeof DEFAULT_PRODUCTS, cadence: 'monthly' | 'annual') =>
    envValue(`BILLING_PRODUCT_${channel.toUpperCase()}_PRO_${cadence.toUpperCase()}`)
    || DEFAULT_PRODUCTS[channel][cadence];

  return {
    enabled: envBoolean('NUXT_BILLING_ENABLED', billingRuntime.enabled ?? false),
    operationsSecret: billingRuntime.operationsSecret || envValue('BILLING_OPERATIONS_SECRET'),
    acquisitionRolloutAt: billingRuntime.acquisitionRolloutAt || envValue('BILLING_ACQUISITION_ROLLOUT_AT') || null,
    quotaEnforcementEnabled: envBoolean('NUXT_BILLING_QUOTA_ENFORCEMENT', billingRuntime.quotaEnforcementEnabled ?? false),
    environment: env,
    channels: {
      web: envBoolean('NUXT_BILLING_WEB_ENABLED', billingRuntime.webEnabled ?? false),
      apple: envBoolean('NUXT_BILLING_APPLE_ENABLED', billingRuntime.appleEnabled ?? false),
      google: envBoolean('NUXT_BILLING_GOOGLE_ENABLED', billingRuntime.googleEnabled ?? false)
    },
    revenueCat: {
      publicKeys: {
        apple: publicBilling.revenueCatIosKey || envValue('NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY'),
        google: publicBilling.revenueCatAndroidKey || envValue('NUXT_PUBLIC_BILLING_REVENUECAT_ANDROID_KEY')
      },
      secretKey: billingRuntime.revenueCatSecretKey || envValue('REVENUECAT_SECRET_KEY'),
      projectId: billingRuntime.revenueCatProjectId || envValue('REVENUECAT_PROJECT_ID'),
      webhookAuthSecret: billingRuntime.revenueCatWebhookAuthSecret || envValue('REVENUECAT_WEBHOOK_AUTH_SECRET'),
      webhookSignatureSecret: billingRuntime.revenueCatWebhookSecret || envValue('REVENUECAT_WEBHOOK_SECRET'),
      external: {
        secretKey: envValue('REVENUECAT_EXTERNAL_SECRET_API_KEY'),
        appId: envValue('REVENUECAT_EXTERNAL_APP_ID')
      }
    },
    webProvider: envValue('NUXT_BILLING_WEB_PROVIDER') === 'cashfree' ? 'cashfree' : 'razorpay',
    razorpay: {
      keyId: envValue('RAZORPAY_KEY_ID'),
      keySecret: envValue('RAZORPAY_KEY_SECRET'),
      webhookSecret: envValue('RAZORPAY_WEBHOOK_SECRET'),
      mode: envValue('RAZORPAY_KEY_ID').startsWith('rzp_live_') ? 'live' : 'test',
      // RAZORPAY_PLAN_<CURRENCY>_<MONTHLY|ANNUAL>; a currency without both plans is not offered.
      plans: Object.fromEntries(WEB_CURRENCY_CODES.map(currency => [currency, {
        monthly: envValue(`RAZORPAY_PLAN_${currency}_MONTHLY`), annual: envValue(`RAZORPAY_PLAN_${currency}_ANNUAL`)
      }])) as Record<WebCurrency, { monthly: string; annual: string }>
    },
    cashfree: {
      clientId: envValue('CASHFREE_CLIENT_ID'),
      clientSecret: envValue('CASHFREE_CLIENT_SECRET'),
      webhookSecret: envValue('CASHFREE_WEBHOOK_SECRET') || envValue('CASHFREE_CLIENT_SECRET'),
      mode: env === 'production' ? 'production' : 'sandbox',
      requirePhoneInternational: envBoolean('CASHFREE_INTERNATIONAL_PHONE_REQUIRED', true)
    },
    payglocal: {
      webhookObserve: envBoolean('NUXT_PAYGLOCAL_WEBHOOK_OBSERVE'),
      publicKeys: {
        common: envValue('NUXT_PAYGLOCAL_PUBLIC_KEY_COMMON'),
        webhook: envValue('NUXT_PAYGLOCAL_PUBLIC_KEY_WEBHOOK')
      }
    },
    reminders: {
      enabled: envBoolean('NUXT_REMINDERS_ENABLED', runtimeConfig.reminders?.enabled ?? false)
    },
    catalog: {
      entitlementId: 'pro',
      products: {
        web: { monthly: product('web', 'monthly'), annual: product('web', 'annual') },
        apple: { monthly: product('apple', 'monthly'), annual: product('apple', 'annual') },
        google: { monthly: product('google', 'monthly'), annual: product('google', 'annual') }
      },
      basePricesUsd: DEFAULT_BASE_PRICES
    }
  };
}

export function isWebBillingConfigured(config: BillingConfig) {
  const { razorpay } = config;
  const provider = config.webProvider === 'razorpay'
    ? Boolean(razorpay.keyId && razorpay.keySecret && razorpay.webhookSecret
      // USD is the fallback every visitor can buy in; other currencies are offered only where both
      // of their plans are configured (webCheckout billableCurrencies). Release still requires all.
      && razorpay.plans.USD.monthly && razorpay.plans.USD.annual)
    : Boolean(config.cashfree.clientId && config.cashfree.clientSecret);
  return Boolean(provider && config.revenueCat.external.secretKey && config.revenueCat.secretKey && config.revenueCat.projectId);
}

/** Background web-billing work (renewal syncs, cancellations, refunds, the RevenueCat queue) must
 * keep running for existing subscribers even when new checkouts are off, misconfigured (e.g. a
 * missing plan id) or switched to another provider: it needs only some provider's API keys. */
export function isWebSyncConfigured(config: BillingConfig) {
  const providerKeys = Boolean((config.razorpay.keyId && config.razorpay.keySecret) || (config.cashfree.clientId && config.cashfree.clientSecret));
  return Boolean(providerKeys && config.revenueCat.external.secretKey && config.revenueCat.secretKey && config.revenueCat.projectId);
}

export function getPurchaseChannelStatus(config = getBillingConfig()) {
  const serverConfigured = Boolean(
    config.enabled
    && config.revenueCat.secretKey
    && config.revenueCat.projectId
  );
  const statusFor = (channel: PurchaseChannel) => {
    if (!config.enabled) return { enabled: false, reason: 'billing_disabled' } as const;
    if (!config.channels[channel]) return { enabled: false, reason: 'channel_disabled' } as const;
    const channelConfigured = channel === 'web' ? isWebBillingConfigured(config) : Boolean(config.revenueCat.publicKeys[channel]);
    if (!serverConfigured || !channelConfigured) return { enabled: false, reason: 'channel_misconfigured' } as const;
    return { enabled: true, reason: null } as const;
  };
  return {
    web: statusFor('web'),
    apple: statusFor('apple'),
    google: statusFor('google')
  };
}
