import { homePayloadSchema } from '~~/lib/domain/home';
import { fetchHomePayload } from '~~/server/db/repositories/home';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const query = getQuery(event);
  const forDate = typeof query.forDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.forDate)
    ? query.forDate
    : null;

  const payload = await fetchHomePayload(userId, forDate);
  return homePayloadSchema.parse(payload);
});
