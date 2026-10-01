
export interface BillingConfig {
  enabled: boolean;
  operationsSecret: string;
  acquisitionRolloutAt: string | null;
  quotaEnforcementEnabled: boolean;
  environment: 'development' | 'staging' | 'production' | 'test';
  channels: {
    paddle: boolean;
    apple: boolean;
    google: boolean;
  };
  revenueCat: {
    publicKeys: {
      paddle: string;
      apple: string;
      google: string;
    };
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
    products: Record<'paddle' | 'apple' | 'google', {
      monthly: string;
      annual: string;
    }>;
    returningPaddleProducts: {
      monthly: string;
      annual: string;
    };
    basePricesUsd: {
      free: number;
      proMonthly: number;
      proAnnual: number;
    };
  };
}

const DEFAULT_PRODUCTS = {
  paddle: { monthly: 'allmydays_pro_monthly', annual: 'allmydays_pro_annual' },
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
  const envValue = (name: string) => String(process.env[name] || '').trim();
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
      paddle: envBoolean('NUXT_BILLING_PADDLE_ENABLED', billingRuntime.paddleEnabled ?? false),
      apple: envBoolean('NUXT_BILLING_APPLE_ENABLED', billingRuntime.appleEnabled ?? false),
      google: envBoolean('NUXT_BILLING_GOOGLE_ENABLED', billingRuntime.googleEnabled ?? false)
    },
    revenueCat: {
      publicKeys: {
        paddle: publicBilling.revenueCatWebKey || envValue('NUXT_PUBLIC_BILLING_REVENUECAT_WEB_KEY'),
        apple: publicBilling.revenueCatIosKey || envValue('NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY'),
        google: publicBilling.revenueCatAndroidKey || envValue('NUXT_PUBLIC_BILLING_REVENUECAT_ANDROID_KEY')
      },
      secretKey: billingRuntime.revenueCatSecretKey || process.env.REVENUECAT_SECRET_KEY || '',
      projectId: billingRuntime.revenueCatProjectId || process.env.REVENUECAT_PROJECT_ID || '',
      webhookAuthSecret: billingRuntime.revenueCatWebhookAuthSecret || envValue('REVENUECAT_WEBHOOK_AUTH_SECRET'),
      webhookSignatureSecret: billingRuntime.revenueCatWebhookSecret || envValue('REVENUECAT_WEBHOOK_SECRET')
    },
    reminders: {
      enabled: envBoolean('NUXT_REMINDERS_ENABLED', runtimeConfig.reminders?.enabled ?? false)
    },
    catalog: {
      entitlementId: 'pro',
      products: {
        paddle: { monthly: product('paddle', 'monthly'), annual: product('paddle', 'annual') },
        apple: { monthly: product('apple', 'monthly'), annual: product('apple', 'annual') },
        google: { monthly: product('google', 'monthly'), annual: product('google', 'annual') }
      },
      returningPaddleProducts: {
        monthly: envValue('BILLING_PRODUCT_PADDLE_PRO_MONTHLY_RETURNING'),
        annual: envValue('BILLING_PRODUCT_PADDLE_PRO_ANNUAL_RETURNING')
      },
      basePricesUsd: DEFAULT_BASE_PRICES
    }
  };
}

export function getPurchaseChannelStatus(config = getBillingConfig(), options: { hasUsedTrial?: boolean } = {}) {
  const serverConfigured = Boolean(
    config.enabled
    && config.revenueCat.secretKey
    && config.revenueCat.projectId
  );
  const statusFor = (channel: 'paddle' | 'apple' | 'google') => {
    if (!config.enabled) return { enabled: false, reason: 'billing_disabled' } as const;
    if (!config.channels[channel]) return { enabled: false, reason: 'channel_disabled' } as const;
    if (!serverConfigured || !config.revenueCat.publicKeys[channel]) {
      return { enabled: false, reason: 'channel_misconfigured' } as const;
    }
    if (channel === 'paddle' && options.hasUsedTrial
      && (!config.catalog.returningPaddleProducts.monthly || !config.catalog.returningPaddleProducts.annual)) {
      return { enabled: false, reason: 'returning_offer_misconfigured' } as const;
    }
    return { enabled: true, reason: null } as const;
  };
  return {
    paddle: statusFor('paddle'),
    apple: statusFor('apple'),
    google: statusFor('google')
  };
}
