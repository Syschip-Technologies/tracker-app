import { z } from 'zod';
import { disableCache } from '~~/server/utils/auth';
import { resolveSharedDeletionProviderIdentity } from '~~/server/utils/accountDeletionJobs';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const operationIdSchema = z.string().uuid();
const bodySchema = z.object({ action: z.literal('preserve-shared-provider-identity') }).strict();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const id = operationIdSchema.safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid operation ID' });
  const body = bodySchema.safeParse(await readBoundedJsonBody(event, 1024, 'Resolution request is too large'));
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid resolution request' });
  const job = await resolveSharedDeletionProviderIdentity(id.data);
  if (!job) throw createError({ statusCode: 409, statusMessage: 'Operation is not eligible for this resolution' });
  return { id: job.id, state: job.state, phase: job.phase, nextAttemptAt: job.nextAttemptAt };
});
