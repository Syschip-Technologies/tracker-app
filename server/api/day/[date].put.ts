import { z } from 'zod';
import { upsertDayEntry } from '~~/server/database/repositories/appData';
import { serverSupabaseUser } from '#supabase/server';
// getRouterParam, readBody, createError, and setResponseHeader are auto-imported

const PatchSchema = z.object({
  text: z.string().optional(),
  diaryEntry: z.string().optional().nullable(),
  color: z.enum(['red', 'yellow', 'green', 'neutral']).optional(),
  completedHabits: z.array(z.string()).optional()
});

export default defineEventHandler(async (event) => {
  const claims = await serverSupabaseUser(event);
  if (!claims) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBody(event);
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' });
  }

  const patch = PatchSchema.parse(body);
  const uid = (claims as any)?.sub || (claims as any)?.id;
  const saved = await upsertDayEntry(uid, date, patch);

  // Ensure response isn't cached by any intermediary
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');

  // If deleted, return 204 No Content; otherwise return the saved entry
  if (saved === null) {
    event.node.res.statusCode = 204;
    return null;
  }

  return saved;
});
