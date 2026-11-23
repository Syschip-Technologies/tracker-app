import { webOffers } from '~~/server/utils/billing/webCheckout';

// Public: the currency web checkout would charge this visitor (local where offered, else USD), for the pricing page when no server render
// seeded it (useVisitorCurrency). Varies by request country, so it is never cached.
export default defineEventHandler((event) => {
  setResponseHeader(event, 'cache-control', 'no-store');
  return { currency: webOffers(event).suggestedCurrency };
});
