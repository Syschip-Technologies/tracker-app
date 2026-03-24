import { homePayloadSchema } from '~~/lib/domain/home';
import { fetchHomePayload } from '~~/server/db/repositories/home';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const payload = await fetchHomePayload(userId);
  return homePayloadSchema.parse(payload);
});
