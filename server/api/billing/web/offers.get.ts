import { requireUserId } from '~~/server/utils/auth';
import { webOffers } from '~~/server/utils/billing/webCheckout';

export default defineEventHandler(async (event) => {
  await requireUserId(event);
  return webOffers(event);
});
