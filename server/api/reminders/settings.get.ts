import { disableCache, requireUserId } from '~~/server/utils/auth';
import { ensureReminderAccountSettings } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const settings = await ensureReminderAccountSettings(userId);
  disableCache(event);
  return { settings };
});
