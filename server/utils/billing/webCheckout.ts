import { runtimeEnv } from '~~/server/utils/runtimeEnv';
import crypto from 'node:crypto';
import { createError, getHeader, type H3Event } from 'h3';
import { getBillingConfig, getPurchaseChannelStatus, type WebCurrency } from '~~/server/utils/billingConfig';
import { getOrCreateBillingCustomer } from '~~/server/db/repositories/billing';
import { abandonCheckoutRow, createCheckoutRow, getOpenWebSubscription, OpenWebSubscriptionExists, requestWebCancel, setWebProviderRef } from '~~/server/db/repositories/webBilling';
import { getVerifiedAccountEmail } from '~~/server/utils/auth';
import { configuredWebOrigin } from '~~/server/utils/mutationOrigin';
import { isPurchasableAccess } from '~~/lib/domain/billing';
import { normalizePhone, webCurrencyForCountry, type WebCheckoutRequest, type WebOffersResponse } from '~~/lib/domain/webBilling';
import { WEB_CATALOG_VERSION, WEB_CHECKOUT_TTL_MS, WEB_PRICES } from './webCatalog';
import { cancelMandate, CashfreeError, createCheckout } from './providers/cashfree';

export function requestCountry(event: H3Event) {
  const country = String(getHeader(event, 'cf-ipcountry') || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : null;
}

export function webOffers(event: H3Event): WebOffersResponse {
  const config = getBillingConfig();
  const country = requestCountry(event);
  return {
    enabled: getPurchaseChannelStatus(config).web.enabled,
    suggestedCurrency: webCurrencyForCountry(country),
    suggestedCountry: country,
    offers: (Object.keys(WEB_PRICES) as WebCurrency[]).flatMap(currency =>
      (['annual', 'monthly'] as const).map(cadence => ({ cadence, currency, amountMinor: WEB_PRICES[currency][cadence] }))),
    requiresPhone: { INR: true, USD: config.cashfree.requirePhoneInternational || !runtimeEnv('CASHFREE_DEFAULT_PHONE') }
  };
}

/** Starts a hosted Cashfree checkout. The ledger row is written first and its id is the provider
 * subscription id, so retries are idempotent; access appears only after server verification and
 * RevenueCat acceptance, never from the browser return. */
export async function startWebCheckout(event: H3Event, userId: string, input: WebCheckoutRequest) {
  const config = getBillingConfig();
  if (!getPurchaseChannelStatus(config).web.enabled) {
    throw createError({ statusCode: 503, statusMessage: 'Web subscriptions are not available yet' });
  }
  const { getAccountBillingStatus } = await import('~~/server/utils/entitlements');
  const { syncWebSubscription } = await import('./webSync');
  let open = await getOpenWebSubscription(userId, config.environment);
  if (open && (open.state === 'grace' || open.state === 'on_hold')) {
    // Replacing a failing payment method: end the old mandate first (no new charge is raised once
    // cancellation is recorded), so the account never holds two renewable mandates. Its unpaid
    // grace access ends now; the new checkout charges a fresh first period.
    await requestWebCancel(userId, config.environment);
    await syncWebSubscription(open.id);
    open = await getOpenWebSubscription(userId, config.environment);
    if (open && open.state !== 'checkout') {
      throw createError({ statusCode: 409, statusMessage: 'Your previous subscription is still closing. Try again in a minute.' });
    }
  }
  const status = await getAccountBillingStatus(userId, true);
  if (status.isPro || !isPurchasableAccess(status.accessStatus)) {
    throw createError({ statusCode: 409, statusMessage: status.isPro ? 'You already have Pro' : 'Purchases could not be verified. Refresh and try again.' });
  }
  if (open?.state === 'checkout') {
    // Restarting checkout: confirm the old session was not paid, then kill its mandate so it can
    // never be paid later without a matching open ledger row.
    if (await syncWebSubscription(open.id) === 'synced') {
      open = await getOpenWebSubscription(userId, config.environment);
      if (open?.state === 'checkout') {
        await cancelMandate(config.cashfree, open.id);
        // Abandon only when a fresh provider read confirms the old mandate is dead.
        await syncWebSubscription(open.id);
        open = await getOpenWebSubscription(userId, config.environment);
      }
    }
    if (open?.state === 'checkout') {
      throw createError({ statusCode: 409, statusMessage: 'Your previous checkout is still settling. Try again in a minute.' });
    }
  }
  if (open) throw createError({ statusCode: 409, statusMessage: 'A web subscription already exists for this account' });
  const email = await getVerifiedAccountEmail(event, userId);
  if (!email) throw createError({ statusCode: 403, statusMessage: 'Verify your email before subscribing' });
  const phoneRequired = input.currency === 'INR' || config.cashfree.requirePhoneInternational;
  const phone = input.phone ? normalizePhone(input.phone) : (phoneRequired ? '' : runtimeEnv('CASHFREE_DEFAULT_PHONE'));
  if (!phone) throw createError({ statusCode: 400, statusMessage: 'Enter a phone number for renewal notices' });
  const origin = configuredWebOrigin(event);
  if (!origin) throw createError({ statusCode: 503, statusMessage: 'Web subscriptions are not available yet' });

  const customer = await getOrCreateBillingCustomer(userId);
  const id = `amd_${crypto.randomUUID().replace(/-/g, '')}`;
  const now = new Date();
  try {
    await createCheckoutRow({
      id, userId, environment: config.environment, provider: 'cashfree', appUserId: customer.appUserId, customerEmail: email,
      cadence: input.cadence, currency: input.currency, amountMinor: WEB_PRICES[input.currency][input.cadence],
      catalogVersion: WEB_CATALOG_VERSION, checkoutExpiresAt: new Date(now.getTime() + WEB_CHECKOUT_TTL_MS).toISOString(),
      billingCountry: input.billingCountry, billingState: input.billingState ?? null, ipCountry: requestCountry(event)
    });
  } catch (error) {
    if (error instanceof OpenWebSubscriptionExists) {
      throw createError({ statusCode: 409, statusMessage: 'A checkout is already in progress. Finish it or wait a few minutes.' });
    }
    throw error;
  }
  try {
    const result = await createCheckout(config.cashfree, {
      subscriptionId: id, cadence: input.cadence, currency: input.currency, amountMinor: WEB_PRICES[input.currency][input.cadence],
      email, phone, returnUrl: `${origin}/api/billing/web/return?ref=${id}`, now
    });
    await setWebProviderRef(id, result.providerRef);
    return { subscriptionId: id, sessionId: result.sessionId, mode: config.cashfree.mode };
  } catch (error) {
    // Only a definite rejection proves no provider subscription exists. A timeout may have created
    // one, so the row stays in checkout and the scheduler cancels and abandons it after its TTL.
    if (error instanceof CashfreeError && !error.retryable) await abandonCheckoutRow(id).catch(() => undefined);
    console.error('[billing] web_checkout_failed', { code: (error as { code?: string })?.code ?? 'unexpected' });
    throw createError({ statusCode: 502, statusMessage: 'Checkout could not start. Try again shortly.' });
  }
}
