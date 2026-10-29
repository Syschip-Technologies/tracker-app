import { z } from 'zod';
import { operatorRetryExport } from '~~/server/db/repositories/accountExports';
import { disableCache } from '~~/server/utils/auth';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

const exportIdSchema = z.string().uuid();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const id = exportIdSchema.safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid export ID' });
  const job = await operatorRetryExport(id.data);
  if (!job) throw createError({ statusCode: 409, statusMessage: 'Export is not eligible for retry' });
  return { id: job.id, state: job.state, phase: job.phase, nextAttemptAt: job.nextAttemptAt };
});
