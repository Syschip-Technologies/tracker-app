import { runtimeEnv } from '~~/server/utils/runtimeEnv';
import crypto from 'node:crypto';
import { createError, getHeader, type H3Event } from 'h3';
import { getBillingConfig, getPurchaseChannelStatus, type BillingConfig, type WebCurrency } from '~~/server/utils/billingConfig';
import { getOrCreateBillingCustomer } from '~~/server/db/repositories/billing';
import { abandonCheckoutRow, createCheckoutRow, getOpenWebSubscription, getWebSubscription, OpenWebSubscriptionExists, requestWebCancel, setWebProviderRef, type WebSubscriptionRow } from '~~/server/db/repositories/webBilling';
import { getVerifiedAccountEmail } from '~~/server/utils/auth';
import { configuredWebOrigin } from '~~/server/utils/mutationOrigin';
import { isPurchasableAccess } from '~~/lib/domain/billing';
import { normalizePhone, razorpayContact, WEB_CURRENCY_CODES, webCurrenciesFor, type WebCheckoutRequest, type WebCheckoutStart, type WebOffersResponse } from '~~/lib/domain/webBilling';
import { WEB_CATALOG_VERSION, WEB_CHECKOUT_TTL_MS, WEB_PRICES } from './webCatalog';
import { CashfreeError, createCheckout } from './providers/cashfree';
import * as razorpay from './providers/razorpay';
import { WebProviderError } from './providers/providerError';

/** The connection's country from Cloudflare: the `cf-ipcountry` header, else the Worker request's
 * `cf.country`. Empty when neither is present (local development). */
function connectionCountryRaw(event: H3Event) {
  const header = String(getHeader(event, 'cf-ipcountry') || '').trim();
  if (header) return header;
  const platform = (event.context as { _platform?: { cloudflare?: { request?: Request & { cf?: { country?: unknown } } } } })._platform;
  const country = platform?.cloudflare?.request?.cf?.country;
  return typeof country === 'string' ? country.trim() : '';
}

export function requestCountry(event: H3Event) {
  const country = connectionCountryRaw(event).toUpperCase();
  return /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : null;
}

/** The currencies this visitor may buy in, local first (`webCurrenciesFor`), limited to what the
 * provider can bill: Razorpay needs both plans for a currency, Cashfree bills USD and INR only.
 * Deployed Workers (preview included, which can run live keys during the pilot) need the
 * connection's country; only local development, which has no Cloudflare metadata, skips it. */
function offeredCurrencies(event: H3Event, config: BillingConfig): WebCurrency[] {
  return webCurrenciesFor(connectionCountryRaw(event), import.meta.dev === true).filter(currency => currency === 'USD'
    || (config.webProvider === 'razorpay'
      ? Boolean(config.razorpay.plans[currency]?.monthly && config.razorpay.plans[currency]?.annual)
      : currency === 'INR'));
}

export function webOffers(event: H3Event): WebOffersResponse {
  const config = getBillingConfig();
  const country = requestCountry(event);
  const currencies = offeredCurrencies(event, config);
  return {
    enabled: getPurchaseChannelStatus(config).web.enabled,
    provider: config.webProvider,
    suggestedCurrency: currencies[0] ?? 'USD',
    suggestedCountry: country,
    currencies,
    offers: currencies.flatMap(currency =>
      (['annual', 'monthly'] as const).map(cadence => ({ cadence, currency, amountMinor: WEB_PRICES[currency][cadence] }))),
    // Razorpay checkout always asks for a contact; collecting it here (prefilled read-only) saves a step there.
    requiresPhone: Object.fromEntries(WEB_CURRENCY_CODES.map(currency => [currency, config.webProvider === 'razorpay' || currency === 'INR'
      || config.cashfree.requirePhoneInternational || !runtimeEnv('CASHFREE_DEFAULT_PHONE')])) as Record<WebCurrency, boolean>
  };
}

const planChecks = new Map<string, Promise<boolean>>();

/** Refuses checkout when the configured Razorpay plan does not bill exactly the catalog price
 * (a misconfigured plan would charge the wrong amount on every renewal). Cached per isolate. */
async function razorpayPlanFor(config: BillingConfig, currency: WebCurrency, cadence: 'monthly' | 'annual') {
  const planId = config.razorpay.plans[currency]?.[cadence];
  if (!planId) return null;
  let check = planChecks.get(planId);
  if (!check) {
    check = razorpay.fetchPlan(config.razorpay, planId)
      .then(plan => razorpay.planMatches(plan, currency, cadence, WEB_PRICES[currency][cadence]))
      .catch((error) => { planChecks.delete(planId); throw error; });
    planChecks.set(planId, check);
  }
  if (!await check) {
    console.error('[billing] razorpay_plan_mismatch', { currency, cadence });
    return null;
  }
  return planId;
}

/** Remembers the checkout number on the account so the next checkout is prefilled. Best effort:
 * a failure here must never block a checkout that is ready to open. */
async function rememberPhone(userId: string, contact: string) {
  const { upsertUserPreferences } = await import('~~/server/db/repositories/userPreferences');
  await upsertUserPreferences(userId, { billingPhone: contact }).catch(() => undefined);
}

function razorpayStart(config: BillingConfig, row: WebSubscriptionRow, ref: string, email: string, contact: string): WebCheckoutStart {
  return { provider: 'razorpay', subscriptionId: row.id, keyId: config.razorpay.keyId, providerSubscriptionId: ref,
    mode: config.razorpay.mode, prefill: { email, contact } };
}

/** Starts a hosted Cashfree checkout. The ledger row is written first and its id is the provider
 * subscription id, so retries are idempotent; access appears only after server verification and
 * RevenueCat acceptance, never from the browser return. */
export async function startWebCheckout(event: H3Event, userId: string, input: WebCheckoutRequest): Promise<WebCheckoutStart> {
  const config = getBillingConfig();
  if (!getPurchaseChannelStatus(config).web.enabled) {
    throw createError({ statusCode: 503, statusMessage: 'Web subscriptions are not available yet' });
  }
  if (!offeredCurrencies(event, config).includes(input.currency)) {
    throw createError({ statusCode: 400, statusMessage: 'That currency is not offered where you are. Refresh and choose again.' });
  }
  if (config.webProvider === 'razorpay') return await startRazorpayCheckout(event, userId, input, config);
  const { getAccountBillingStatus } = await import('~~/server/utils/entitlements');
  const { syncWebSubscription, cancelProviderMandate, closedMandatesSettled } = await import('./webSync');
  let open = await getOpenWebSubscription(userId, config.environment);
  if (open && (open.state === 'grace' || open.state === 'on_hold')) {
    await endFailingSubscription(config, open);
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
        await cancelProviderMandate(open);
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
  if (!await closedMandatesSettled(userId, config.environment)) {
    throw createError({ statusCode: 409, statusMessage: 'Your previous subscription is still closing. Try again in a minute.' });
  }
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
    return { provider: 'cashfree', subscriptionId: id, sessionId: result.sessionId, mode: config.cashfree.mode };
  } catch (error) {
    // Only a definite rejection proves no provider subscription exists. A timeout may have created
    // one, so the row stays in checkout and the scheduler cancels and abandons it after its TTL.
    if (error instanceof CashfreeError && !error.retryable) await abandonCheckoutRow(id).catch(() => undefined);
    console.error('[billing] web_checkout_failed', { code: (error as { code?: string })?.code ?? 'unexpected' });
    throw createError({ statusCode: 502, statusMessage: 'Checkout could not start. Try again shortly.' });
  }
}


/** Ends a failing Razorpay subscription so the customer can pay with a new card. Only a
 * subscription Razorpay itself reports as `halted` (retries exhausted) is ended, read fresh: a
 * cached status can be stale (a card update through Razorpay's link reactivates it), and during
 * `pending` retries the renewal may still succeed. The cancellation must be confirmed terminal
 * before the ledger records it, so a refused cancel can never free the slot for a second mandate. */
async function endHaltedRazorpaySubscription(config: BillingConfig, row: WebSubscriptionRow) {
  const { syncWebSubscription, resolveRazorpayRef } = await import('./webSync');
  const unavailable = () => createError({ statusCode: 503, statusMessage: 'We could not check your current subscription. Try again shortly.' });
  const ref = await resolveRazorpayRef(row).catch(() => null);
  if (!ref) throw unavailable();
  let live = await razorpay.fetchRazorpaySubscriptionStatus(config.razorpay, ref).catch(() => undefined);
  if (live === undefined) throw unavailable();
  if (live === null) {
    console.error('[billing] razorpay_replace_unverified', { subscription: row.id });
    throw unavailable();
  }
  if (live !== 'halted' && !razorpay.RAZORPAY_TERMINAL_STATUSES.has(live)) {
    await syncWebSubscription(row.id).catch(() => undefined);
    throw createError({ statusCode: 409, statusMessage: live === 'active'
      ? 'Your subscription is active again. Refresh to see it.'
      : 'Your renewal payment is still being retried. Use the link in the email from Razorpay to update your card, or try again in a day.' });
  }
  if (live === 'halted') {
    await razorpay.cancelSubscription(config.razorpay, ref).catch(() => undefined);
    live = await razorpay.fetchRazorpaySubscriptionStatus(config.razorpay, ref).catch(() => undefined);
    if (!live || !razorpay.RAZORPAY_TERMINAL_STATUSES.has(live)) {
      throw createError({ statusCode: 409, statusMessage: 'Your previous subscription is still closing. Try again in a minute.' });
    }
  }
  await requestWebCancel(row.userId, config.environment, row.id);
  await syncWebSubscription(row.id);
}

/** Replacing a failing payment method (grace or on_hold): the old subscription is ended through its
 * own provider, whichever provider the new checkout uses, so the account never holds two renewable
 * mandates. Its unpaid grace access ends now; the new checkout charges a fresh first period. */
async function endFailingSubscription(config: BillingConfig, row: WebSubscriptionRow) {
  if (row.provider === 'razorpay') return await endHaltedRazorpaySubscription(config, row);
  const { syncWebSubscription } = await import('./webSync');
  await requestWebCancel(row.userId, config.environment, row.id);
  await syncWebSubscription(row.id);
}

/** Razorpay checkout. The ledger row is written first; the Razorpay subscription is bound to it
 * before the browser gets anything, so a payment can never land on an unknown subscription. An
 * ambiguous create (timeout, or a failed bind) keeps the same attempt open: the next click or sync
 * recovers it by `notes.amd_id` and resumes the same `sub_`. Access comes only from synced
 * provider state, never from the browser. */
async function startRazorpayCheckout(event: H3Event, userId: string, input: WebCheckoutRequest, config: BillingConfig): Promise<WebCheckoutStart> {
  const { getAccountBillingStatus } = await import('~~/server/utils/entitlements');
  const { syncWebSubscription, resolveRazorpayRef, cancelProviderMandate, closedMandatesSettled } = await import('./webSync');
  const contact = razorpayContact(input.currency, input.phone);
  if (!contact) {
    throw createError({ statusCode: 400, statusMessage: input.currency === 'INR'
      ? 'Enter an Indian mobile number for INR plans' : 'Enter your phone number with its country code, for example +1 415 555 0100' });
  }
  const email = await getVerifiedAccountEmail(event, userId);
  if (!email) throw createError({ statusCode: 403, statusMessage: 'Verify your email before subscribing' });

  let open = await getOpenWebSubscription(userId, config.environment);
  if (open && (open.state === 'grace' || open.state === 'on_hold')) {
    await endFailingSubscription(config, open);
    open = await getOpenWebSubscription(userId, config.environment);
    if (open && open.state !== 'checkout') {
      throw createError({ statusCode: 409, statusMessage: 'Your previous subscription is still closing. Try again in a minute.' });
    }
  }
  const status = await getAccountBillingStatus(userId, true);
  if (status.isPro || !isPurchasableAccess(status.accessStatus)) {
    throw createError({ statusCode: 409, statusMessage: status.isPro ? 'You already have Pro' : 'Purchases could not be verified. Refresh and try again.' });
  }
  // Neither a resumed nor a new checkout is handed out while a closed mandate can still charge.
  if (!await closedMandatesSettled(userId, config.environment)) {
    throw createError({ statusCode: 409, statusMessage: 'Your previous subscription is still closing. Try again in a minute.' });
  }
  if (open?.state === 'checkout') {
    // A previous attempt: resume it only when a fresh sync succeeded (so its provider still knows
    // it), it belongs to Razorpay, is the same plan and still has time. Otherwise end it through
    // its own provider; a new one opens only once it is confirmed closed.
    const synced = await syncWebSubscription(open.id) === 'synced';
    open = await getOpenWebSubscription(userId, config.environment);
    if (synced && open?.state === 'checkout') {
      if (open.provider === 'razorpay') {
        const sameOffer = open.cadence === input.cadence && open.currency === input.currency;
        const fresh = !open.checkoutExpiresAt || Date.parse(open.checkoutExpiresAt) - Date.now() > 20 * 60_000;
        const ref = await resolveRazorpayRef(open).catch(() => null);
        if (sameOffer && fresh && ref) {
          await rememberPhone(userId, contact);
          return razorpayStart(config, open, ref, email, contact);
        }
      }
      await cancelProviderMandate(open).catch(() => undefined);
      await syncWebSubscription(open.id);
      open = await getOpenWebSubscription(userId, config.environment);
    }
    if (open?.state === 'checkout') {
      throw createError({ statusCode: 409, statusMessage: 'Your previous checkout is still settling. Try again in a minute.' });
    }
  }
  if (open) throw createError({ statusCode: 409, statusMessage: 'A web subscription already exists for this account' });

  const planId = await razorpayPlanFor(config, input.currency, input.cadence).catch(() => null);
  if (!planId) throw createError({ statusCode: 503, statusMessage: 'Web subscriptions are not available right now. Try again later.' });
  const customer = await getOrCreateBillingCustomer(userId);
  const id = `amd_${crypto.randomUUID().replace(/-/g, '')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + WEB_CHECKOUT_TTL_MS);
  try {
    await createCheckoutRow({
      id, userId, environment: config.environment, provider: 'razorpay', appUserId: customer.appUserId, customerEmail: email,
      cadence: input.cadence, currency: input.currency, amountMinor: WEB_PRICES[input.currency][input.cadence],
      catalogVersion: WEB_CATALOG_VERSION, checkoutExpiresAt: expiresAt.toISOString(),
      billingCountry: input.billingCountry, billingState: input.billingState ?? null, ipCountry: requestCountry(event)
    });
  } catch (error) {
    if (error instanceof OpenWebSubscriptionExists) {
      throw createError({ statusCode: 409, statusMessage: 'A checkout is already in progress. Finish it or wait a few minutes.' });
    }
    throw error;
  }
  let created: { providerRef: string } | null = null;
  try {
    // Razorpay refuses the authorisation payment after expire_by; a little before our own TTL.
    created = await razorpay.createSubscription(config.razorpay, {
      amdId: id, planId, cadence: input.cadence, expireBy: Math.floor((expiresAt.getTime() - 10 * 60_000) / 1000), environment: config.environment
    });
    await setWebProviderRef(id, created.providerRef);
    const bound = await getWebSubscription(id);
    if (bound?.providerRef !== created.providerRef) throw new Error('razorpay_bind_mismatch');
    await rememberPhone(userId, contact);
    return razorpayStart(config, bound, created.providerRef, email, contact);
  } catch (error) {
    // Only a definite rejection of the create proves no Razorpay subscription exists. A timeout or a
    // failed bind leaves the attempt open for recovery (next click or the scheduler).
    if (!created && error instanceof WebProviderError && !error.retryable) await abandonCheckoutRow(id).catch(() => undefined);
    console.error('[billing] web_checkout_failed', { code: (error as { code?: string; message?: string })?.code ?? 'unexpected' });
    throw createError({ statusCode: 502, statusMessage: 'Checkout could not start. Try again shortly.' });
  }
}
