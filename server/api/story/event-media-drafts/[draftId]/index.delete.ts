import { createError } from 'h3';
import { discardEventMediaDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  const deleted = await discardEventMediaDraft(userId, draftId);
  const paths = deleted
    .filter((item): item is { originalPathname: string; displayPathname: string | null; thumbPathname: string } => !!item)
    .flatMap((item) => [item.originalPathname, item.displayPathname, item.thumbPathname].filter(Boolean) as string[]);
  if (paths.length) {
    await Promise.allSettled(paths.map(pathname => removeOwnedMediaBlob(userId, pathname)));
  }
  return { ok: true };
});
