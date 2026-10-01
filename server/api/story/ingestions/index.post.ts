import { STORY_INGESTION_DRAFT_MAX_BYTES, storyIngestionCreateSchema } from '~~/lib/domain/storyIngestion';
import { createStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  await enforceBurstRateLimit(event, 'ai', userId);
  disableCache(event);
  if (!getStoryIngestionConfig(event).enabled) {
    throw createError({ statusCode: 403, statusMessage: 'Life Setup is not available', data: { code: 'feature_unavailable' } });
  }
  const parsed = storyIngestionCreateSchema.safeParse(await readBoundedJsonBody(
    event, STORY_INGESTION_DRAFT_MAX_BYTES, 'Life Setup request is too large'
  ));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid Life Setup request' });
  const input = parsed.data;
  const draft = await createStoryIngestionDraft({ userId, ...input });
  event.node.res.statusCode = 201;
  return draft;
});
