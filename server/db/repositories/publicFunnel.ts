import { executeD1Batch } from '../client'
import {
  countDay, NONE, UNKNOWN,
  type PublicEntry, type PublicSignupAttribution
} from '~~/lib/domain/publicFunnel'

const INCREMENT_SQL = `INSERT INTO public_funnel_counts
  (day, kind, entry_page, entry_version, source, medium, campaign, cta_page, cta_placement, count)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  ON CONFLICT (day, kind, entry_page, entry_version, source, medium, campaign, cta_page, cta_placement)
  DO UPDATE SET count = count + 1`

function errorMessage(error: unknown) {
  return String((error as Error)?.message ?? error)
}

/** One external-entry document request to a public page. */
export async function recordPublicEntry(entry: PublicEntry, now = new Date()) {
  await executeD1Batch([{
    sql: INCREMENT_SQL,
    params: [countDay(now), 'entry', entry.page, entry.version, entry.source, entry.medium, entry.campaign, NONE, NONE]
  }])
}

/**
 * Counts an account's signup once: the receipt insert and the increment commit in one batch, so a failed
 * increment leaves no receipt and a retry can still count. A receipt that already exists means the account was
 * counted (false); an inactive account is never counted (false). Any other failure is thrown.
 */
export async function recordPublicSignup(userId: string, attribution: PublicSignupAttribution, now = new Date()) {
  const day = countDay(now)
  try {
    await executeD1Batch([
      { sql: 'INSERT INTO public_signup_receipts (user_id, counted_on) VALUES (?, ?)', params: [userId, day] },
      {
        sql: INCREMENT_SQL,
        params: [day, 'signup', attribution.entryPage || UNKNOWN, attribution.entryVersion || UNKNOWN,
          attribution.source || UNKNOWN, attribution.medium || UNKNOWN, attribution.campaign || UNKNOWN,
          attribution.ctaPage || NONE, attribution.ctaPlacement || NONE]
      }
    ])
    return true
  } catch (error) {
    const message = errorMessage(error)
    if (/UNIQUE constraint failed: public_signup_receipts\.user_id/i.test(message)) return false
    if (message.includes('account_inactive')) return false
    throw error
  }
}
