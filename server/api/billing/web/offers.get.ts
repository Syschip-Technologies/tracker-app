import { requireUserId } from '~~/server/utils/auth';
import { webOffers } from '~~/server/utils/billing/webCheckout';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const savedPhone = await fetchUserPreferences(userId).then(result => result.prefs.billingPhone).catch(() => null);
  return { ...webOffers(event), savedPhone };
});
