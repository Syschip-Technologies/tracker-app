import { z } from 'zod';
import { planIdSchema } from '~~/lib/domain/billing';
import { setDevelopmentBillingPlan } from '~~/server/db/repositories/billingDevelopment';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { assertDevApiRoute } from '~~/server/utils/devApi';
import { getAccountBillingStatus } from '~~/server/utils/entitlements';

const bodySchema = z.object({ plan: planIdSchema }).strict();

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);

  const { plan } = bodySchema.parse(await readBody(event));
  await setDevelopmentBillingPlan(userId, plan);
  return await getAccountBillingStatus(userId);
});
