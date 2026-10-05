import { createError, readBody } from 'h3';
import { z } from 'zod';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { updateReminderSchedule } from '~~/server/db/repositories/reminders';
import { HABIT_REMINDER_MODES, REMINDER_DESTINATIONS } from '~~/lib/domain/reminders';

const UpdateSchema = z.object({
  expectedRevision: z.number().int().positive(),
  title: z.string().max(100).nullable().optional(),
  destination: z.enum(REMINDER_DESTINATIONS).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).optional(),
  habitReminderMode: z.enum(HABIT_REMINDER_MODES).optional(),
  timezone: z.string().min(1).optional(),
  enabled: z.boolean().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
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
