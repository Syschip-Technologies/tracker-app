import { requireUserId } from '~~/server/utils/auth';
import { handleReservedMultipartUpload } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);

  return await handleReservedMultipartUpload(event, userId, 'desktop');
});
