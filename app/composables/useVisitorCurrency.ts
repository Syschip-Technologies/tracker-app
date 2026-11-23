import { webCurrencyForCountry, type WebCurrencyCode } from '~~/lib/domain/webBilling'

/**
 * The currency web checkout will charge this visitor (`webCurrencyForCountry`, from Cloudflare's country
 * header). Read during server render and kept in payload state, so hydration and client navigation agree; the
 * public layout seeds it on every public page. Entered through a page that did not seed it (login renders
 * without that layout), the first client use asks the server once and USD shows until it answers.
 */
export function useVisitorCurrency() {
  const currency = useState<WebCurrencyCode | null>('visitor-currency', () => import.meta.server
    ? webCurrencyForCountry((useRequestHeaders(['cf-ipcountry'])['cf-ipcountry'] ?? '').trim().toUpperCase() || null)
    : null)
  if (import.meta.client && !currency.value) {
    currency.value = 'USD'
    useAppApi().fetchApi<{ currency: WebCurrencyCode }>('/api/billing/web/currency')
      .then(response => { currency.value = response.currency })
      .catch(() => {})
  }
  return computed<WebCurrencyCode>(() => currency.value ?? 'USD')
}
