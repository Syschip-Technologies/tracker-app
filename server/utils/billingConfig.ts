
export interface BillingConfig {
  enabled: boolean;
  quotaEnforcementEnabled: boolean;
  environment: 'development' | 'staging' | 'production' | 'test';
  channels: {
    paddle: boolean;
    apple: boolean;
    google: boolean;
  };
  revenueCat: {
    publicKey: string;
    secretKey: string;
    projectId: string;
    webhookAuthSecret: string;
    webhookSignatureSecret: string;
  };
  reminders: {
    enabled: boolean;
  };
  catalog: {
    entitlementId: string;
    products: {
      proMonthly: string;
      proAnnual: string;
    };
    basePricesUsd: {
      free: number;
      proMonthly: number;
      proAnnual: number;
    };
  };
}

const DEFAULT_PRODUCTS = {
  proMonthly: 'pro_monthly',
  proAnnual: 'pro_annual'
};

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

  const env = process.env.NODE_ENV === 'test'
    ? 'test'
    : (runtimeConfig.public?.appEnv || process.env.NUXT_PUBLIC_APP_ENV || 'development') as BillingConfig['environment'];

  const billingRuntime = runtimeConfig.billing || {};
  const publicBilling = runtimeConfig.public?.billing || {};

  return {
    enabled: billingRuntime.enabled ?? (process.env.NUXT_BILLING_ENABLED === 'true'),
    quotaEnforcementEnabled: billingRuntime.quotaEnforcementEnabled ?? (process.env.NUXT_BILLING_QUOTA_ENFORCEMENT_ENABLED !== 'false'),
    environment: env,
    channels: {
      paddle: billingRuntime.paddleEnabled ?? (process.env.NUXT_BILLING_PADDLE_ENABLED === 'true'),
      apple: billingRuntime.appleEnabled ?? (process.env.NUXT_BILLING_APPLE_ENABLED === 'true'),
      google: billingRuntime.googleEnabled ?? (process.env.NUXT_BILLING_GOOGLE_ENABLED === 'true')
    },
    revenueCat: {
      publicKey: publicBilling.revenueCatPublicKey || process.env.NUXT_PUBLIC_REVENUECAT_KEY || '',
      secretKey: billingRuntime.revenueCatSecretKey || process.env.REVENUECAT_SECRET_KEY || '',
      projectId: billingRuntime.revenueCatProjectId || process.env.REVENUECAT_PROJECT_ID || '',
      webhookAuthSecret: billingRuntime.webhookAuthorizationSecret || process.env.REVENUECAT_WEBHOOK_AUTH_SECRET || '',
      webhookSignatureSecret: billingRuntime.webhookSignatureSecret || process.env.REVENUECAT_WEBHOOK_SIGNATURE_SECRET || ''
    },
    reminders: {
      enabled: runtimeConfig.reminders?.enabled ?? (process.env.NUXT_REMINDERS_ENABLED === 'true')
    },
    catalog: {
      entitlementId: 'pro',
      products: {
        proMonthly: process.env.BILLING_PRODUCT_PRO_MONTHLY || DEFAULT_PRODUCTS.proMonthly,
        proAnnual: process.env.BILLING_PRODUCT_PRO_ANNUAL || DEFAULT_PRODUCTS.proAnnual
      },
      basePricesUsd: DEFAULT_BASE_PRICES
    }
  };
}
