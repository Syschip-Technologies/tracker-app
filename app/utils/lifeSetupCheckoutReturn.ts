// T0049: "Save all with Pro" on web leaves for Cashfree's hosted checkout. The draft lives on the server,
// so the return only needs to know which account's Life Setup review to reopen instead of Settings → Plan.
const CHECKOUT_RETURN_KEY = 'all-my-days:life-setup-checkout-return:v1'
const CHECKOUT_RETURN_TTL_MS = 60 * 60 * 1000

type LifeSetupCheckoutReturn = { userId: string; draftId: string }

export function rememberLifeSetupCheckoutReturn(userId: string, draftId: string) {
  try {
    sessionStorage.setItem(CHECKOUT_RETURN_KEY, JSON.stringify({ userId, draftId, at: Date.now() }))
  } catch { /* the return falls back to Settings → Plan */ }
}

function parse(raw: string | null): LifeSetupCheckoutReturn | null {
  const value = raw ? JSON.parse(raw) as { userId?: unknown; draftId?: unknown; at?: unknown } : null
  return typeof value?.userId === 'string' && typeof value.draftId === 'string' && typeof value.at === 'number'
    && Date.now() - value.at < CHECKOUT_RETURN_TTL_MS ? { userId: value.userId, draftId: value.draftId } : null
}

/** The remembered review, without consuming it; stale or malformed entries count as none. */
export function peekLifeSetupCheckoutReturn(): LifeSetupCheckoutReturn | null {
  try {
    return parse(sessionStorage.getItem(CHECKOUT_RETURN_KEY))
  } catch {
    return null
  }
}

/** Reads and clears the remembered review. */
export function readLifeSetupCheckoutReturn(): LifeSetupCheckoutReturn | null {
  const value = peekLifeSetupCheckoutReturn()
  try {
    sessionStorage.removeItem(CHECKOUT_RETURN_KEY)
  } catch { /* nothing to clear */ }
  return value
}
