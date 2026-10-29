import { claimAcquisitionOffer } from '~~/server/db/repositories/billing';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  return { show: await claimAcquisitionOffer(userId) };
});
