import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import type { QuotaResource } from '~~/lib/domain/billing';

export function useBillingPaywall() {
  const open = useState<boolean>('billing_contextual_paywall_open', () => false);
  const reason = useState<QuotaResource | null>('billing_contextual_paywall_reason', () => null);

  const handleMutationError = (error: unknown) => {
    const problem = billingMutationProblem(error);
    if (!problem) return null;
    if (problem.code === 'quota_exceeded' && problem.resource) {
      reason.value = problem.resource;
      open.value = true;
    }
    return problem;
  };

  return { open, reason, handleMutationError };
}
