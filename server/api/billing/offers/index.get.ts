import { requireUserId, disableCache } from '~~/server/utils/auth';
import { getAcquisitionOffer } from '~~/server/db/repositories/billing';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const offer = await getAcquisitionOffer(userId);
  disableCache(event);
  return { offer };
});
