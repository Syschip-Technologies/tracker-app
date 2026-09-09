import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '~~/server/db/client';
import { accountDeletionJobs } from '~~/server/db/schema';
import { disableCache } from '~~/server/utils/auth';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

const operationIdSchema = z.string().uuid();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const id = operationIdSchema.safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid operation ID' });
  const job = await getDb().select().from(accountDeletionJobs)
    .where(eq(accountDeletionJobs.id, id.data)).get();
  if (!job) throw createError({ statusCode: 404, statusMessage: 'Operation not found' });
  return {
    id: job.id,
    state: job.state,
    phase: job.phase,
    attempts: job.attempts,
    errorCode: job.errorCode,
    nextAttemptAt: job.nextAttemptAt,
    acceptedAt: job.acceptedAt,
    completedAt: job.completedAt,
    updatedAt: job.updatedAt
  };
});
