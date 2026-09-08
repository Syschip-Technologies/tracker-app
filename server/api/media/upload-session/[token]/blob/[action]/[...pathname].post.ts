import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { handleReservedMultipartUpload } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);
  return await handleReservedMultipartUpload(event, session.userId, 'phone');
});
