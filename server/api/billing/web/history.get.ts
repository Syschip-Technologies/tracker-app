import { requireUserId } from '~~/server/utils/auth';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { listWebBillingHistory } from '~~/server/db/repositories/webBilling';

/** Web payment history for Settings → Plan. Monthly renewals are not emailed; they are listed here. */
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  return { payments: await listWebBillingHistory(userId, getBillingConfig().environment) };
});
