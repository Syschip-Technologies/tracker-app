import { defineEventHandler } from 'h3'
import { recordRetentionActivity } from '~~/server/db/repositories/retentionActivity'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { z } from 'zod'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

const bodySchema = z.object({
  surface: z.enum(['today', 'other']).default('other'),
  nativeForeground: z.boolean().default(false),
  // The device zone; the account time zone follows it until the user picks one.
  timezone: z.string().max(64).optional().catch(undefined)
})

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  // Like readBody(...).catch(), an empty or malformed body falls back to the default surface; only oversize fails.
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large').catch((error: { statusCode?: number }) => {
    if (error?.statusCode === 413) throw error
    return {}
  }))
  const result = await recordRetentionActivity(userId, {
    foreground: true,
    nativeForeground: body.nativeForeground,
    todaySurface: body.surface === 'today',
    deviceTimezone: body.timezone
  })
  disableCache(event)
  return result
})
