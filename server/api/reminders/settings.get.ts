import { getQuery } from 'h3';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { ensureReminderAccountSettings } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const requestedTimezone = getQuery(event).timezone;
  const suggestedTimezone = typeof requestedTimezone === 'string' && requestedTimezone.length <= 64
    ? requestedTimezone
    : undefined;
  const settings = await ensureReminderAccountSettings(userId, suggestedTimezone);
  disableCache(event);
  return { settings };
});
