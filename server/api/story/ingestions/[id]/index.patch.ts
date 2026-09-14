import { STORY_INGESTION_DRAFT_MAX_BYTES, storyIngestionPatchSchema } from '~~/lib/domain/storyIngestion';
import { patchStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  await enforceBurstRateLimit(event, 'ai', userId);
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const parsed = storyIngestionPatchSchema.safeParse(await readBoundedJsonBody(
    event, STORY_INGESTION_DRAFT_MAX_BYTES, 'Life Setup draft is too large'
  ));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid Life Setup draft update' });
  return await patchStoryIngestionDraft(userId, id, parsed.data);
});
