import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getAccountBillingStatus } from '~~/server/utils/entitlements';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event, { allowDemo: false });
  return await getAccountBillingStatus(userId);
});
