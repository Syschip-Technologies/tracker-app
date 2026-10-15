import { createError } from 'h3';
import { z } from 'zod';
import { disableCache } from '~~/server/utils/auth';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { sandboxApprovalApplies } from '~~/server/utils/revenueCat';
import { refreshAccountEntitlement } from '~~/server/utils/entitlements';
import { revokeSandboxApproval } from '~~/server/db/repositories/billing';
import { SANDBOX_APPROVAL_REASONS, approveSandboxAccount } from '~~/server/db/repositories/billingSandboxApprovals';

const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve'),
    userId: z.string().min(1).max(200),
    reason: z.enum(SANDBOX_APPROVAL_REASONS),
    note: z.string().max(200).optional()
  }),
  z.object({ action: z.literal('revoke'), userId: z.string().min(1).max(200) })
]);

/**
 * Operator-only approval of verified RevenueCat sandbox purchases on production for one canonical
 * account (App Review demo account, owner, accepted beta tester), or its withdrawal. Revocation
 * removes sandbox access atomically; both then re-verify with RevenueCat on a best-effort basis.
 */
export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  disableCache(event);
  const input = Body.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'));
  const environment = getBillingConfig().environment;
  let approval = null;
  if (input.action === 'approve') {
    approval = await approveSandboxAccount({ userId: input.userId, environment, reason: input.reason, note: input.note ?? null });
    if (!approval) throw createError({ statusCode: 404, statusMessage: 'Active account not found' });
  } else if (!await revokeSandboxApproval(input.userId, environment)) {
    throw createError({ statusCode: 503, statusMessage: 'Approval withdrawn; access recompute is contended, retry revoke' });
  }
  const refreshed = await refreshAccountEntitlement(input.userId).then(() => true, () => false);
  return { ok: true, environment, appliesInEnvironment: sandboxApprovalApplies(environment), approval, refreshed };
});
