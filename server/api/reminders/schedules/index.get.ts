import { requireUserId, disableCache } from '~~/server/utils/auth';
import { listReminderSchedules } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const schedules = await listReminderSchedules(userId);
  disableCache(event);
  return { schedules };
});
