import { createError, readBody } from 'h3';
import { z } from 'zod';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { updateReminderSchedule } from '~~/server/db/repositories/reminders';

const UpdateSchema = z.object({
  habitId: z.string().nullable().optional(),
  title: z.string().max(100).nullable().optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).optional(),
  timezone: z.string().min(1).optional(),
  enabled: z.boolean().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing schedule id' });
  }

  const body = await readBody(event);
  const parsed = UpdateSchema.parse(body);

  const schedule = await updateReminderSchedule(userId, id, parsed);

  disableCache(event);
  return { schedule };
});
