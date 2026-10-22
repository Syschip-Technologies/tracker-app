// T0049: once this account's first-run Life Setup check is settled on a device, entering /app costs no request.
const SETTLED_PREFIX = 'all-my-days:life-setup-first-run:v1:'

export function firstRunLifeSetupSettled(userId: string) {
  try {
    return localStorage.getItem(`${SETTLED_PREFIX}${userId}`) === '1'
  } catch {
    return false
  }
}

export function settleFirstRunLifeSetup(userId: string) {
  try {
    localStorage.setItem(`${SETTLED_PREFIX}${userId}`, '1')
  } catch { /* the server marker still prevents a second offer */ }
}

/** Set for the session after one first-run redirect, so a failed open cannot loop back to Story. */
export const useFirstRunLifeSetupAttempted = () => useState<string | null>('life-setup-first-run-attempted', () => null)
