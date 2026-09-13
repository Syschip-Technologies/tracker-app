import { defineEventHandler } from 'h3'
import { claimContextualReminderOffer } from '~~/server/db/repositories/reminders'
import { disableCache, requireUserId } from '~~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const claimed = await claimContextualReminderOffer(userId)
  disableCache(event)
  return { claimed }
})
