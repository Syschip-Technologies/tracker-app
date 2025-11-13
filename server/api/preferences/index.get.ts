import { fetchUserPreferences } from '~~/server/database/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  return await fetchUserPreferences(userId);
});
