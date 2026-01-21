import { fetchAppData } from '~~/server/database/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getQuery } from 'h3';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const query = getQuery(event);
  const from = typeof query.from === 'string' ? query.from : undefined;
  const to = typeof query.to === 'string' ? query.to : undefined;
  const all = typeof query.all === 'string' ? query.all : undefined;

  if (process.env.NODE_ENV !== 'production' && (all === '1' || all === 'true')) {
    return await fetchAppData(userId, { from: '0000-01-01', to: '9999-12-31' });
  }

  return await fetchAppData(userId, { from, to });
});
