import { createError, getHeader, setResponseStatus } from 'h3';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { publicExportStatus, retryExport } from '~~/server/db/repositories/accountExports';
import { getAccountDataFeatureFlags } from '~~/server/db/repositories/accountLifecycle';
import { assertAccountArchiveExportCapabilities } from '~~/server/utils/accountArchiveStorage';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event, { allowDemo: false });
  await enforceBurstRateLimit(event, 'account', `export:${userId}`);
  disableCache(event);
  if (!(await getAccountDataFeatureFlags(event)).exportRequestsEnabled) {
    throw createError({ statusCode: 503, statusMessage: 'Account export requests are temporarily unavailable' });
  }
  assertAccountArchiveExportCapabilities();
  const id = getRouterParam(event, 'id');
  const requestKey = String(getHeader(event, 'idempotency-key') || '').trim();
  if (!id || !/^[A-Za-z0-9:_-]{12,128}$/.test(requestKey)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid retry request' });
  }
  const job = await retryExport(userId, id, requestKey);
  if (!job) throw createError({ statusCode: 503, statusMessage: 'Export retry could not be scheduled' });
  setResponseStatus(event, 202);
  return { export: publicExportStatus(job) };
});
