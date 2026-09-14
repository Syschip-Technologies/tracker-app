import { createError, getHeader, setResponseStatus } from 'h3';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { requestExport, publicExportStatus } from '~~/server/db/repositories/accountExports';
import { getAccountDataFeatureFlags } from '~~/server/db/repositories/accountLifecycle';
import { assertAccountArchiveExportCapabilities } from '~~/server/utils/accountArchiveStorage';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event, { allowDemo: false });
  await enforceBurstRateLimit(event, 'account', `export:${userId}`);
  disableCache(event);
  const flags = await getAccountDataFeatureFlags(event);
  if (!flags.exportRequestsEnabled) {
    throw createError({ statusCode: 503, statusMessage: 'Account export requests are temporarily unavailable' });
  }
  assertAccountArchiveExportCapabilities();
  const requestKey = String(getHeader(event, 'idempotency-key') || '').trim();
  if (!/^[A-Za-z0-9:_-]{12,128}$/.test(requestKey)) {
    throw createError({ statusCode: 400, statusMessage: 'A valid idempotency key is required' });
  }
  const job = await requestExport(userId, requestKey);
  if (!job) throw createError({ statusCode: 503, statusMessage: 'Export could not be scheduled' });
  setResponseStatus(event, 202);
  return { export: publicExportStatus(job) };
});
