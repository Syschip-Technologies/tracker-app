import { fetchAppData } from '~~/server/db/repositories/appData';
import { disableCache, requestContentRevision, requireUserId } from '~~/server/utils/auth';
import { createError, getQuery } from 'h3';

// Clients load at most one calendar year; longer spans are unbounded work.
const MAX_RANGE_DAYS = 366;
const dayNumber = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86_400_000;
const isDateKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(dayNumber(value));

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const query = getQuery(event);
  const from = isDateKey(query.from) ? query.from : undefined;
  const to = isDateKey(query.to) ? query.to : undefined;
  const all = typeof query.all === 'string' ? query.all : undefined;

  if (process.env.NODE_ENV !== 'production' && (all === '1' || all === 'true')) {
    return await fetchAppData(userId, { from: '0000-01-01', to: '9999-12-31' });
  }

  // One-sided ranges would default the other bound and could span all history.
  if (Boolean(from) !== Boolean(to)) {
    throw createError({ statusCode: 400, statusMessage: 'Provide both from and to' });
  }
  if (from && to && Math.abs(dayNumber(to) - dayNumber(from)) + 1 > MAX_RANGE_DAYS) {
    throw createError({ statusCode: 400, statusMessage: `Date range exceeds ${MAX_RANGE_DAYS} days` });
  }

  return await fetchAppData(userId, { from, to }, requestContentRevision(event));
});
