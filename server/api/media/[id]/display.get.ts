import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { mediaCacheSeconds, requireMediaReaderAccess } from '~~/server/utils/mediaAccess';
import { privateMediaResponse } from '~~/server/utils/privateMediaResponse';

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  const { userId, tokenExpires, value: row } = await requireMediaReaderAccess(event, owner => getMediaRow(owner, id));
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  const pathname = row.displayPathname || row.originalPathname;
  const contentType = row.displayContentType || row.originalContentType;
  return await privateMediaResponse(event, {
    pathname, contentType, knownBytes: row.displayBytes ?? row.originalBytes,
    mediaId: row.id, userId, attachment: false,
    // Bytes are immutable per id, so the device may cache them (with an ETag to revalidate). Images reuse that
    // cache; WebKit does not reliably reuse cached video ranges, so the viewer keeps recent players mounted instead
    // (AppPhotoSlideshowModal). Downloads ([id].get.ts) and notification previews stay no-store.
    cacheSeconds: mediaCacheSeconds(tokenExpires) || undefined
  });
});
