import { createError } from 'h3';
import { blob } from 'hub:blob';
import { discardEventMediaDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  const deleted = await discardEventMediaDraft(userId, draftId);
  const paths = deleted
    .filter((item): item is { originalPathname: string; thumbPathname: string } => !!item)
    .flatMap((item) => [item.originalPathname, item.thumbPathname]);
  if (paths.length) {
    await blob.delete(paths).catch(() => {});
  }
  return { ok: true };
});
