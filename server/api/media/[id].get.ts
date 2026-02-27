import { createError, setHeader } from 'h3';
import { blob } from 'hub:blob';
import { getMediaRow } from '~~/server/db/repositories/media';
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

  setHeader(event, 'Cache-Control', 'private, max-age=31536000, immutable');
  setHeader(event, 'Vary', 'Cookie');
  setHeader(event, 'Content-Security-Policy', "default-src 'none';");
  return blob.serve(event, row.originalPathname);
});

