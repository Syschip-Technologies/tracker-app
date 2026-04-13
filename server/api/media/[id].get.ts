import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { readMediaBlob } from '~~/server/utils/blobMedia';
import { requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const row = await getMediaRow(userId, id);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  const file = await readMediaBlob(row.originalPathname, row.originalContentType);
  if (!file) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  return new Response(file.body, {
    headers: {
      'Content-Type': file.contentType,
      'Cache-Control': 'private, max-age=31536000, immutable',
      Vary: 'Cookie',
      'Content-Security-Policy': "default-src 'none';"
    }
  });
});
