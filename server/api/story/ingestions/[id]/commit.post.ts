import { STORY_INGESTION_DRAFT_MAX_BYTES, storyIngestionCommitSchema } from '~~/lib/domain/storyIngestion';
import { commitStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  await enforceBurstRateLimit(event, 'ai', userId);
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const parsed = storyIngestionCommitSchema.safeParse(await readBoundedJsonBody(
    event, STORY_INGESTION_DRAFT_MAX_BYTES, 'Life Setup request is too large'
  ));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid Life Setup confirmation' });
  const input = parsed.data;
  const receipt = await commitStoryIngestionDraft({ userId, draftId: id, ...input });
  await Promise.allSettled([armAcquisitionOffer(event, userId)]);
  return receipt;
});
