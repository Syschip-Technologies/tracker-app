import { getQuery } from 'h3';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { ensureReminderAccountSettings, listReminderSchedules } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const requestedTimezone = getQuery(event).timezone;
  const suggestedTimezone = typeof requestedTimezone === 'string' && requestedTimezone.length <= 64
    ? requestedTimezone
    : undefined;
  const settings = await ensureReminderAccountSettings(userId, suggestedTimezone);
  const schedules = await listReminderSchedules(userId);
  disableCache(event);
  return { settings, schedules };
});
