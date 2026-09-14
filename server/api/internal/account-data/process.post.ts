import { z } from 'zod';
import { disableCache } from '~~/server/utils/auth';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';
import { processOneAccountDeletionJob } from '~~/server/utils/accountDeletionJobs';
import { processOneAccountExportJob } from '~~/server/utils/accountExportJobs';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const bodySchema = z.object({ kind: z.enum(['deletion', 'export', 'both']).default('both') }).strict();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const parsedBody = bodySchema.safeParse(await readBoundedJsonBody(event, 1024, 'Processor request is too large'));
  if (!parsedBody.success) throw createError({ statusCode: 400, statusMessage: 'Invalid processor request' });
  const body = parsedBody.data;
  const deletion = body.kind === 'export' ? null : await processOneAccountDeletionJob();
  const accountExport = body.kind === 'deletion' ? null : await processOneAccountExportJob();
  return { deletion, export: accountExport };
});
