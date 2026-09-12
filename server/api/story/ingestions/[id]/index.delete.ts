import { discardStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { captureServerAnalyticsEvent } from '~~/server/utils/analytics';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const discarded = await discardStoryIngestionDraft(userId, id);
  if (discarded) await Promise.allSettled([captureServerAnalyticsEvent(userId, 'life_setup_discarded', { outcome_code: 'discarded' })]);
  return { ok: true };
});
