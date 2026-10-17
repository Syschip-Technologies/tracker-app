import { disableCache } from '~~/server/utils/auth';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';
import { sandboxApprovalApplies } from '~~/server/utils/revenueCat';
import { listSandboxApprovals } from '~~/server/db/repositories/billingSandboxApprovals';

/** Operator-only list of accounts whose sandbox purchases count in this deployment (T0034). */
export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  disableCache(event);
  const environment = getBillingConfig().environment;
  return {
    environment,
    appliesInEnvironment: sandboxApprovalApplies(environment),
    approvals: await listSandboxApprovals(environment)
  };
});
