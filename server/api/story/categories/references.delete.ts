import { z } from 'zod'
import { clearStoryCategoryReferences } from '~~/server/db/repositories/story'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { invalidateStoryCaches } from '~~/server/utils/storyCache'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

const bodySchema = z.object({ categoryIds: z.array(z.string().min(1).max(48)).max(32) })

export default defineEventHandler(async event => {
  const userId = await requireUserId(event)
  disableCache(event)
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large'))
  await clearStoryCategoryReferences(userId, body.categoryIds)
  await invalidateStoryCaches(userId)
  return { ok: true }
})
