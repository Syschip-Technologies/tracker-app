import { z } from 'zod';
import { upsertDayEntry } from '~~/server/db/repositories/appData';
import { hasJournalLikeContent } from '~~/lib/domain/analytics';
import {
  captureServerAnalyticsEvent,
  countJournalEntries,
  hasDayEntry,
  syncAnalyticsUserProperties
} from '~~/server/utils/analytics';
import { disableCache, requireUserId } from '~~/server/utils/auth';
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
  const hadExistingDay = await hasDayEntry(userId, date);
  const saved = await upsertDayEntry(userId, date, patch);

  disableCache(event);

  const analyticsTasks: Promise<unknown>[] = [syncAnalyticsUserProperties(userId)];

  if (saved && !hadExistingDay) {
    analyticsTasks.push(captureServerAnalyticsEvent(userId, 'day_logged', { source: 'journal' }));
  }

  if (saved && hasJournalLikeContent(saved)) {
    const journalEntriesCount = await countJournalEntries(userId);
    if (journalEntriesCount === 1) {
      analyticsTasks.push(captureServerAnalyticsEvent(userId, 'first_journal_entry', { source: 'journal' }));
    }
  }

  await Promise.allSettled(analyticsTasks);

  // If deleted, return 204 No Content; otherwise return the saved entry
  if (saved === null) {
    event.node.res.statusCode = 204;
    return null;
  }

  return saved;
});
