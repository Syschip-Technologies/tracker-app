import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getBillingEntitlement, getOrCreateBillingCustomer } from '~~/server/db/repositories/billing';
import { getBillingConfig } from '~~/server/utils/billingConfig';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event, { allowDemo: false });
  const [customer, entitlement] = await Promise.all([
    getOrCreateBillingCustomer(userId),
    getBillingEntitlement(userId)
  ]);
  const config = getBillingConfig();
  return {
    appUserId: customer.appUserId,
    hasUsedTrial: Boolean(entitlement?.trialEverStartedAt),
    products: config.catalog.products,
    returningPaddleProducts: config.catalog.returningPaddleProducts
  };
});
