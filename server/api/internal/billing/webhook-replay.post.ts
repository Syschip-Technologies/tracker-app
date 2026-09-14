import { createError } from 'h3';
import { z } from 'zod';
import { requeueWebhookInboxEvent } from '~~/server/db/repositories/billing';
import { disableCache } from '~~/server/utils/auth';
import { processRevenueCatInboxEvent } from '~~/server/utils/billingReconciliation';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const Body = z.object({
  id: z.string().min(1).max(700),
  processNow: z.boolean().default(true)
});

export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  const input = Body.parse(await readBoundedJsonBody(event, 4096, 'Replay request is too large'));
  disableCache(event);
  if (!await requeueWebhookInboxEvent(input.id)) {
    throw createError({ statusCode: 409, statusMessage: 'Event is not replayable in this environment' });
  }
  return {
    ok: true,
    id: input.id,
    status: input.processNow ? (await processRevenueCatInboxEvent(input.id)).status : 'pending'
  };
});
