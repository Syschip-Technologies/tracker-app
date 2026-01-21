import { saveAppData } from '~~/server/database/repositories/appData';
import { requireUserId } from '~~/server/utils/auth';
import { clearUserAppDataCache } from '~~/server/utils/cache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBody(event);
  await saveAppData(userId, body);
  await clearUserAppDataCache(userId);
  return { ok: true };
});
