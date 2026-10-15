import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { requireMediaReader } from '~~/server/utils/mediaAccess';
import { privateMediaResponse } from '~~/server/utils/privateMediaResponse';

export default defineEventHandler(async (event) => {
  const userId = await requireMediaReader(event);
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const row = await getMediaRow(userId, id);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  return await privateMediaResponse(event, {
    pathname: row.originalPathname, contentType: row.originalContentType,
    knownBytes: row.originalBytes, mediaId: row.id, userId, attachment: true
  });
});
