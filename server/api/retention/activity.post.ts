import { defineEventHandler, readBody } from 'h3'
import { recordRetentionActivity } from '~~/server/db/repositories/retentionActivity'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { z } from 'zod'

const bodySchema = z.object({ surface: z.enum(['today', 'other']).default('other'), nativeForeground: z.boolean().default(false) })

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const body = bodySchema.parse(await readBody(event).catch(() => ({})))
  const result = await recordRetentionActivity(userId, {
    foreground: true,
    nativeForeground: body.nativeForeground,
    todaySurface: body.surface === 'today'
  })
  disableCache(event)
  return result
})
