import { listHabits } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  return await listHabits(userId);
});
