import { z } from 'zod';
import { upsertDayEntry } from '~~/server/database/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { clearUserAppDataCache } from '~~/server/utils/cache';
// getRouterParam, readBody, createError, and setResponseHeader are auto-imported

const PatchSchema = z.object({
  text: z.string().optional(),
  journalEntry: z.string().optional().nullable(),
  color: z.enum(['red', 'yellow', 'green', 'neutral']).optional(),
  completedHabits: z.array(z.string()).optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBody(event);
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' });
  }

  const patch = PatchSchema.parse(body);
  const saved = await upsertDayEntry(userId, date, patch);
  await clearUserAppDataCache(userId);

  disableCache(event);

  // If deleted, return 204 No Content; otherwise return the saved entry
  if (saved === null) {
    event.node.res.statusCode = 204;
    return null;
  }

  return saved;
});
