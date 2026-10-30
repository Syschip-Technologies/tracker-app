export type VisitorCurrency = 'USD' | 'INR'

/**
 * The currency to show this visitor: INR in India, USD elsewhere, from Cloudflare's country header. Read during
 * server render and kept in payload state, so hydration and client navigation agree; the public layout seeds it on
 * every public page. A page reached without that server render shows USD.
 */
export function useVisitorCurrency() {
  const currency = useState<VisitorCurrency>('visitor-currency', () =>
    (useRequestHeaders(['cf-ipcountry'])['cf-ipcountry'] ?? '').trim().toUpperCase() === 'IN' ? 'INR' : 'USD')
  return computed(() => currency.value)
}
