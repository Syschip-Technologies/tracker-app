import { requireUserId, disableCache } from '~~/server/utils/auth';
import { dismissAcquisitionOffer } from '~~/server/db/repositories/billing';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  await dismissAcquisitionOffer(userId);
  disableCache(event);
  return { ok: true };
});
