import { z } from 'zod';
import { backfillMediaStorage } from '~~/server/db/repositories/usage';
import { disableCache } from '~~/server/utils/auth';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';
import { getOrCreateBillingCustomer } from '~~/server/db/repositories/billing';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const Body = z.object({
  userId: z.string().uuid(),
  cursor: z.string().min(1).nullable().optional(),
  limit: z.number().int().min(1).max(25).optional(),
  dryRun: z.boolean().optional(),
  finalize: z.boolean().optional()
});

export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  const input = Body.parse(await readBoundedJsonBody(event, 4096, 'Backfill request is too large'));
  disableCache(event);
  if (!input.dryRun && !input.cursor) await getOrCreateBillingCustomer(input.userId);
  return await backfillMediaStorage(input.userId, input);
});
