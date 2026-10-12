import { z } from 'zod';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { createReminderSchedule } from '~~/server/db/repositories/reminders';
import { HABIT_REMINDER_MODES, REMINDER_DESTINATIONS, REMINDER_KINDS } from '~~/lib/domain/reminders';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const CreateSchema = z.object({
  kind: z.enum(REMINDER_KINDS),
  habitId: z.string().nullable().optional(),
  title: z.string().max(100).nullable().optional(),
  destination: z.enum(REMINDER_DESTINATIONS).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
  habitReminderMode: z.enum(HABIT_REMINDER_MODES).optional(),
  timezone: z.string().min(1),
  enabled: z.boolean().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBoundedJsonBody(event, 8 * 1024, 'Request is too large');
  const parsed = CreateSchema.parse(body);

  const schedule = await createReminderSchedule(userId, parsed);

  disableCache(event);
  event.node.res.statusCode = 201;
  return { schedule };
});
