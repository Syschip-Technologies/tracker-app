import { readBody } from 'h3';
import { storyIngestionPatchSchema } from '~~/lib/domain/storyIngestion';
import { patchStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  return await patchStoryIngestionDraft(userId, id, storyIngestionPatchSchema.parse(await readBody(event)));
});
