import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { mediaCacheSeconds, requireMediaReaderAccess } from '~~/server/utils/mediaAccess';
import { privateMediaResponse } from '~~/server/utils/privateMediaResponse';

export default defineEventHandler(async (event) => {
  const { userId, tokenExpires } = await requireMediaReaderAccess(event);
  const id = getRouterParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  const row = await getMediaRow(userId, id);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  const pathname = row.displayPathname || row.originalPathname;
  const contentType = row.displayContentType || row.originalContentType;
  return await privateMediaResponse(event, {
    pathname, contentType, knownBytes: row.displayBytes ?? row.originalBytes,
    mediaId: row.id, userId, attachment: false,
    // Image bytes are immutable per id, so repeat views come from the device cache. Video stays no-store: it is
    // range-streamed and this response has no validator for combining cached ranges.
    cacheSeconds: row.mediaKind === 'image' ? mediaCacheSeconds(tokenExpires) : undefined
  });
});
