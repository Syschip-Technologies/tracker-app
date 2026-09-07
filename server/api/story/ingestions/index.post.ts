import { readBody } from 'h3';
import { storyIngestionCreateSchema } from '~~/lib/domain/storyIngestion';
import { createStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  if (!getStoryIngestionConfig(event).enabled) {
    throw createError({ statusCode: 403, statusMessage: 'Life Setup is not available', data: { code: 'feature_unavailable' } });
  }
  const input = storyIngestionCreateSchema.parse(await readBody(event));
  const draft = await createStoryIngestionDraft({ userId, ...input });
  event.node.res.statusCode = 201;
  return draft;
});
