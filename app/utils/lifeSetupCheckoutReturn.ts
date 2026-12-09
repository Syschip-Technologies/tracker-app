// T0049: "Save all with Pro" on web can leave the page for a hosted checkout. The draft lives on the server,
// so the return only needs to know which account's Life Setup review to reopen, and on which page
// (the /app/welcome first run or the Story modal), instead of Settings → Plan.
const CHECKOUT_RETURN_KEY = 'all-my-days:life-setup-checkout-return:v1'
const CHECKOUT_RETURN_TTL_MS = 60 * 60 * 1000

export type LifeSetupCheckoutSurface = 'story' | 'welcome'
type LifeSetupCheckoutReturn = { userId: string; draftId: string; surface: LifeSetupCheckoutSurface }

export function rememberLifeSetupCheckoutReturn(userId: string, draftId: string, surface: LifeSetupCheckoutSurface) {
  try {
    sessionStorage.setItem(CHECKOUT_RETURN_KEY, JSON.stringify({ userId, draftId, surface, at: Date.now() }))
  } catch { /* the return falls back to Settings → Plan */ }
}

export function parseLifeSetupCheckoutReturn(raw: string | null, now = Date.now()): LifeSetupCheckoutReturn | null {
  const value = raw ? JSON.parse(raw) as { userId?: unknown; draftId?: unknown; surface?: unknown; at?: unknown } : null
  if (typeof value?.userId !== 'string' || typeof value.draftId !== 'string' || typeof value.at !== 'number'
    || now - value.at >= CHECKOUT_RETURN_TTL_MS) return null
  // Entries written before the surface existed came from Story.
  return { userId: value.userId, draftId: value.draftId, surface: value.surface === 'welcome' ? 'welcome' : 'story' }
}

/** The remembered review, without consuming it; stale or malformed entries count as none. */
export function peekLifeSetupCheckoutReturn(): LifeSetupCheckoutReturn | null {
  try {
    return parseLifeSetupCheckoutReturn(sessionStorage.getItem(CHECKOUT_RETURN_KEY))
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

/** Where a checkout return reopens the remembered review. */
export const lifeSetupCheckoutReturnPath = (surface: LifeSetupCheckoutSurface) => surface === 'welcome' ? '/app/welcome' : '/app/story'
