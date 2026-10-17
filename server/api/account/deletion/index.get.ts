import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getAccountDataFeatureFlags } from '~~/server/db/repositories/accountLifecycle';
import { assertAccountDeletionCapabilities } from '~~/server/utils/accountDeletionSecurity';

// Lets the Delete view say up front that deletion is switched off, before the user starts
// verification. The POST endpoints remain the authority and re-check both gates.
export default defineEventHandler(async (event) => {
  await requireUserId(event);
  disableCache(event);
  if (!(await getAccountDataFeatureFlags(event)).deletionAcceptanceEnabled) return { available: false };
  try {
    assertAccountDeletionCapabilities();
    return { available: true };
  } catch {
    return { available: false };
  }
});
