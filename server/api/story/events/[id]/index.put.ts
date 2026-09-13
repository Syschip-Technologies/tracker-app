import { createError, readBody } from 'h3';
import { updateEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyEventUpdateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const body = await readBody(event);
  const payload = storyEventUpdateSchema.parse(body ?? {});
  const updated = await updateEvent(userId, eventId, payload);
  await invalidateStoryCaches(userId);
  if (updated.meaningfulChanged) {
    await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'story' })]);
  }
  return updated.value;
});
