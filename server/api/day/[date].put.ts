import { getRouterParam, readBody, createError } from 'h3';
import { z } from 'zod';
import { upsertDayEntry } from '~~/server/database/repositories/appData';

const PatchSchema = z.object({
  text: z.string().optional(),
  diaryEntry: z.string().optional().nullable(),
  color: z.enum(['red', 'yellow', 'green', 'neutral']).optional(),
  completedHabits: z.array(z.string()).optional()
});

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBody(event);
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' });
  }

  const patch = PatchSchema.parse(body);
  const saved = await upsertDayEntry(date, patch);

  // If deleted, return 204 No Content; otherwise return the saved entry
  if (saved === null) {
    event.node.res.statusCode = 204;
    return null;
  }

  return saved;
});

