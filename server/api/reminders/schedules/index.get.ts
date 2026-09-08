import { requireUserId, disableCache } from '~~/server/utils/auth';
import { ensureReminderAccountSettings, listReminderSchedules } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const [settings, schedules] = await Promise.all([
    ensureReminderAccountSettings(userId),
    listReminderSchedules(userId)
  ]);
  disableCache(event);
  return { settings, schedules };
});
