import { requireUserId, disableCache } from '~~/server/utils/auth';
import { convertAcquisitionOffer } from '~~/server/db/repositories/billing';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  await convertAcquisitionOffer(userId);
  disableCache(event);
  return { ok: true };
});
