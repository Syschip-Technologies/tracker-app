import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  disableCache(event);
  return {
    scope: session.scope,
    dayDate: session.scope === 'journal' ? session.dayDate : null,
    maxDayDate: session.scope === 'journal' ? session.maxDayDate : null,
    draftId: session.scope === 'story-event-draft' ? session.draftId : null,
    expiresAt: session.expiresAt
  };
});
