import { createError } from 'h3';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { handleReservedMultipartUpload, removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token, event);

  const { pathname } = event.context.params ?? {};
  if (!pathname || typeof pathname !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Missing pathname' });
  }

  if (pathname.includes('..')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid pathname' });
  }

  const allowedPrefix = `users/${session.userId}/media/`;
  if (!pathname.startsWith(allowedPrefix)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }

  if (event.context.params?.action === 'remove') {
    return await removeOwnedMediaBlob(session.userId, pathname);
  }
  return await handleReservedMultipartUpload(event, session.userId, 'phone');
});
