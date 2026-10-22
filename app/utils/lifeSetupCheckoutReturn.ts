// T0049: "Save all with Pro" on web leaves for Cashfree's hosted checkout. The draft lives on the server,
// so the return only needs to know that it should reopen that Life Setup review instead of Settings → Plan.
const CHECKOUT_RETURN_KEY = 'all-my-days:life-setup-checkout-return:v1'
const CHECKOUT_RETURN_TTL_MS = 60 * 60 * 1000

export function rememberLifeSetupCheckoutReturn(draftId: string) {
  try {
    sessionStorage.setItem(CHECKOUT_RETURN_KEY, JSON.stringify({ draftId, at: Date.now() }))
  } catch { /* the return falls back to Settings → Plan */ }
}

/** Reads and clears the remembered review; stale or malformed entries count as none. */
export function readLifeSetupCheckoutReturn(): string | null {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_RETURN_KEY)
    sessionStorage.removeItem(CHECKOUT_RETURN_KEY)
    const value = raw ? JSON.parse(raw) as { draftId?: unknown; at?: unknown } : null
    return typeof value?.draftId === 'string' && typeof value.at === 'number'
      && Date.now() - value.at < CHECKOUT_RETURN_TTL_MS ? value.draftId : null
  } catch {
    return null
  }
}
