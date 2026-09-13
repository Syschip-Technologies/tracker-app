import { createError, readBody } from 'h3';
import { dateKeySchema } from '~~/lib/domain/appData';
import { habitEntryInputSchema } from '~~/lib/domain/habits';
import { upsertHabitEntryForDateWithOutcome } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  const rawDate = event.context.params?.date;
  if (!habitId || !rawDate) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id or entry date' });
  }

  const entryDate = dateKeySchema.parse(rawDate);
  const body = await readBody(event);
  const payload = habitEntryInputSchema.parse({ ...(body ?? {}), entryDate });
  const entry = await upsertHabitEntryForDateWithOutcome(userId, habitId, entryDate, payload);
  if (entry.meaningfulReportChanged) {
    await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'habit' })]);
  }
  return entry.value;
});
