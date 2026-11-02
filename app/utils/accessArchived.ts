import { billingMutationProblem } from '~~/lib/domain/billingErrors'

export const ACCESS_ARCHIVED_EVENT = 'billing:access-archived'

/** T0051: any API write refused because the trial ended announces it once, app-wide; `pages/app.vue`
 * answers with the archive's Pro offer, so no write path needs its own handling. */
export function announceAccessArchived(error: unknown) {
  if (!import.meta.client || billingMutationProblem(error)?.code !== 'access_archived') return
  window.dispatchEvent(new CustomEvent(ACCESS_ARCHIVED_EVENT))
}
