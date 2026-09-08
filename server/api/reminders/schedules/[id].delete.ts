import { createError } from 'h3';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { deleteReminderSchedule } from '~~/server/db/repositories/reminders';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing schedule id' });
  }

  await deleteReminderSchedule(userId, id);

  disableCache(event);
  return { ok: true };
});
