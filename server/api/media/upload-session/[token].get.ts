import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  disableCache(event);
  return {
    scope: session.scope,
    dayDate: session.dayDate,
    maxDayDate: session.maxDayDate,
    expiresAt: session.expiresAt,
    uploadPrefix: `users/${session.userId}/media`
  };
});
