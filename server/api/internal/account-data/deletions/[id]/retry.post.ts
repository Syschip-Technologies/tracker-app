import { z } from 'zod';
import { disableCache } from '~~/server/utils/auth';
import { retryAccountDeletionJob } from '~~/server/utils/accountDeletionJobs';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

const operationIdSchema = z.string().uuid();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const id = operationIdSchema.safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid operation ID' });
  const job = await retryAccountDeletionJob(id.data);
  if (!job) throw createError({ statusCode: 409, statusMessage: 'Operation is not eligible for retry' });
  return { id: job.id, state: job.state, phase: job.phase, nextAttemptAt: job.nextAttemptAt };
});
