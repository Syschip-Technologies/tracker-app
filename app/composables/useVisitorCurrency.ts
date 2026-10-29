import type { WebCurrencyCode } from '~~/lib/domain/webBilling'

/**
 * The currency web checkout will charge this visitor: INR in India, USD elsewhere, from Cloudflare's
 * country header (same rule as `server/utils/billing/webCheckout.ts`). Read once during server render and
 * kept in payload state, so client navigation and hydration agree; the public layout seeds it on every page.
 */
export function useVisitorCurrency() {
  const country = useState<string | null>('visitor-country', () =>
    import.meta.server ? (useRequestHeaders(['cf-ipcountry'])['cf-ipcountry'] ?? '').trim().toUpperCase() || null : null)
  return computed<WebCurrencyCode>(() => country.value === 'IN' ? 'INR' : 'USD')
}
