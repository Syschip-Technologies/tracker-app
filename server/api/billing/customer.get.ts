import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getOrCreateBillingCustomer } from '~~/server/db/repositories/billing';
import { getBillingConfig } from '~~/server/utils/billingConfig';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event, { allowDemo: false });
  const customer = await getOrCreateBillingCustomer(userId);
  return {
    appUserId: customer.appUserId,
    products: getBillingConfig().catalog.products
  };
});
