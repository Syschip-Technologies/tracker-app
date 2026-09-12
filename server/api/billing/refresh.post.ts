import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getAccountBillingStatus } from '~~/server/utils/entitlements';
import { claimClientBillingRefresh } from '~~/server/db/repositories/billing';
import { createError } from 'h3';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event, { allowDemo: false });
  if (!await claimClientBillingRefresh(userId)) {
    throw createError({ statusCode: 429, statusMessage: 'Purchases were refreshed moments ago. Wait briefly and retry.' });
  }
  // Force refresh from RevenueCat
  return await getAccountBillingStatus(userId, true);
});
