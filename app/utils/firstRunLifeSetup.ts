// T0049: once this account's first-run Life Setup check is settled on a device, entering /app costs no request.
export const LIFE_SETUP_WELCOME_PATH = '/app/welcome'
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

/** Set for the session once the first-run question is answered (or /app/welcome was entered), so tab
 * changes do not ask again and leaving /app/welcome cannot loop back to it. */
export const useFirstRunLifeSetupAttempted = () => useState<string | null>('life-setup-first-run-attempted', () => null)

/** Account whose /app/welcome save just reconciled; Story consumes it once to show the next-step card. */
export const useLifeSetupCompletedHandoff = () => useState<string | null>('life-setup-completed-handoff', () => null)
