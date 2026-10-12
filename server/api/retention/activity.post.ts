import { defineEventHandler } from 'h3'
import { recordRetentionActivity } from '~~/server/db/repositories/retentionActivity'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { z } from 'zod'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

const bodySchema = z.object({ surface: z.enum(['today', 'other']).default('other') })

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  // Like readBody(...).catch(), an empty or malformed body falls back to the default surface; only oversize fails.
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large').catch((error: { statusCode?: number }) => {
    if (error?.statusCode === 413) throw error
    return {}
  }))
  const result = await recordRetentionActivity(userId, {
    foreground: true,
    todaySurface: body.surface === 'today'
  })
  disableCache(event)
  return result
})
