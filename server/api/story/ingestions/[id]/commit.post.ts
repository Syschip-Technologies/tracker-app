import { readBody } from 'h3';
import { storyIngestionCommitSchema } from '~~/lib/domain/storyIngestion';
import { commitStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const input = storyIngestionCommitSchema.parse(await readBody(event));
  return await commitStoryIngestionDraft({ userId, draftId: id, ...input });
});
