import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { readMediaBlob } from '~~/server/utils/blobMedia';
import { requireMediaReader } from '~~/server/utils/mediaAccess';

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

  const file = await readMediaBlob(row.thumbPathname, row.thumbContentType);
  if (!file) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  return new Response(file.body, {
    headers: {
      'Content-Type': file.contentType,
      // Media rows are immutable per id. Per-session (Vary) private caching avoids
      // re-downloading every grid thumbnail; originals remain no-store.
      'Cache-Control': 'private, max-age=86400',
      Vary: 'Origin, Cookie, Authorization',
      'Content-Security-Policy': "default-src 'none';",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    }
  });
});
