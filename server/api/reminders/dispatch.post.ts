import { disableCache } from '~~/server/utils/auth';
import { evaluateAndDispatchReminders } from '~~/server/utils/reminderScheduler';

export default defineEventHandler(async (event) => {
  const result = await evaluateAndDispatchReminders(event);
  disableCache(event);
  return result;
});
