import { fetchUserPreferences, preferencesForClient } from '~~/server/db/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  return preferencesForClient(await fetchUserPreferences(userId));
});
