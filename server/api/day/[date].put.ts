import { z } from 'zod';
import { upsertDayEntryWithOutcome } from '~~/server/db/repositories/appData';
import { hasJournalLikeContent } from '~~/lib/domain/analytics';
import { journalStatusSelectionsSchema, journalTagIdsSchema } from '~~/lib/domain/journal';
import {
  captureServerAnalyticsEvent,
  countJournalEntries,
  hasDayEntry,
  syncAnalyticsUserProperties
} from '~~/server/utils/analytics';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
// getRouterParam, readBody, createError, and setResponseHeader are auto-imported

const PatchSchema = z.object({
  text: z.string().optional(),
  journalEntry: z.string().optional().nullable(),
  color: z.enum(['red', 'yellow', 'green', 'neutral']).optional(),
  statusSelections: journalStatusSelectionsSchema.optional(),
  tagIds: journalTagIdsSchema.optional(),
  completedHabits: z.array(z.string()).optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBoundedJsonBody(event, 64 * 1024, 'Journal entry is too large');
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' });
  }

  const patch = PatchSchema.parse(body);
  let hadExistingDay = false;
  try {
    hadExistingDay = await hasDayEntry(userId, date);
  } catch {
    console.warn('[api/day] existing_check_failed', { code: 'query_failed' });
  }
  const outcome = await upsertDayEntryWithOutcome(userId, date, patch);
  const saved = outcome.value;

  disableCache(event);

  const analyticsTasks: Promise<unknown>[] = [syncAnalyticsUserProperties(userId)];
  const analyticsEntry = saved ?? patch;

  if (saved !== null && !hadExistingDay) {
    analyticsTasks.push(captureServerAnalyticsEvent(userId, 'day_logged', { source: 'journal' }));
  }

  if (saved !== null && outcome.meaningfulJournalChanged && hasJournalLikeContent(analyticsEntry)) {
    analyticsTasks.push(recordRetentionActivityAfterCommit(userId, { actionKind: 'journal' }));
    analyticsTasks.push(armAcquisitionOffer(event, userId));
    try {
      const journalEntriesCount = await countJournalEntries(userId);
      if (journalEntriesCount === 1) {
        analyticsTasks.push(captureServerAnalyticsEvent(userId, 'first_journal_entry', { source: 'journal' }));
      }
    } catch {
      console.warn('[api/day] analytics_count_failed', { code: 'query_failed' });
    }
  }
  await Promise.allSettled(analyticsTasks);

  // If deleted, return 204 No Content; otherwise return the saved entry
  if (saved === null) {
    event.node.res.statusCode = 204;
    return null;
  }

  if (typeof saved === 'undefined') {
    return null;
  }

  return saved;
});
