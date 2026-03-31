import { readBody } from 'h3';
import { createHabit } from '~~/server/db/repositories/habits';
import {
  captureServerAnalyticsEvent,
  countHabitsForUser,
  syncAnalyticsUserProperties
} from '~~/server/utils/analytics';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitCreateSchema } from '~~/lib/domain/habits';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const body = await readBody(event);
  const payload = habitCreateSchema.parse(body ?? {});
  const habit = await createHabit(userId, payload);

  const habitCount = await countHabitsForUser(userId);
  await Promise.allSettled([
    syncAnalyticsUserProperties(userId),
    ...(habitCount === 1
      ? [captureServerAnalyticsEvent(userId, 'first_habit_created', { source: 'habits' })]
      : [])
  ]);

  event.node.res.statusCode = 201;
  return habit;
});
