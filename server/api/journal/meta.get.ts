import { fetchJournalMeta } from '~~/server/db/repositories/appData';
import { disableCache, requestContentRevision, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  return await fetchJournalMeta(userId, requestContentRevision(event));
});

