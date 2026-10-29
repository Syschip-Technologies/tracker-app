import { z } from 'zod';
import { planIdSchema } from '~~/lib/domain/billing';
import { setDevelopmentBillingPlan } from '~~/server/db/repositories/billingDevelopment';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { assertDevApiRoute } from '~~/server/utils/devApi';

const bodySchema = z.object({ plan: planIdSchema }).strict();

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);
  const userId = await requireUserId(event);
  disableCache(event);

  const { plan } = bodySchema.parse(await readBoundedJsonBody(event, 1024, 'Request is too large'));
  await setDevelopmentBillingPlan(userId, plan);
  return { ok: true, plan };
});
