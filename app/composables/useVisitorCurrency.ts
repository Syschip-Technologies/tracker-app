import type { WebCurrencyCode } from '~~/lib/domain/webBilling'

const STATE_KEY = 'visitor-currency'

/**
 * The currency web checkout will charge this visitor, from the same resolver checkout uses
 * (`/api/billing/web/currency`: the visitor's local currency where it is offered and billable, else
 * USD), so the pricing page never shows a currency checkout would not offer. Kept in payload state,
 * so hydration and client navigation agree.
 */
export async function seedVisitorCurrency() {
  const currency = useState<WebCurrencyCode | null>(STATE_KEY, () => null)
  if (currency.value) return
  // Server render forwards the visitor's request (and its Cloudflare country); the client uses the app API base.
  const request = import.meta.server
    ? useRequestFetch()<{ currency: WebCurrencyCode }>('/api/billing/web/currency')
    : useAppApi().fetchApi<{ currency: WebCurrencyCode }>('/api/billing/web/currency')
  currency.value = await request
    .then(response => response.currency)
    .catch(() => 'USD' as const)
}

/** The seeded currency; USD until a page has seeded it (`seedVisitorCurrency`). */
export function useVisitorCurrency() {
  const currency = useState<WebCurrencyCode | null>(STATE_KEY, () => null)
  return computed<WebCurrencyCode>(() => currency.value ?? 'USD')
}
