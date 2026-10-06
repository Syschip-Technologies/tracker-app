import { z } from 'zod'
import { createError } from 'h3'
import { disableCache, getVerifiedAccountCreatedAt, requireUserId } from '~~/server/utils/auth'
import { updateAnalyticsConsent } from '~~/server/db/repositories/analyticsConsent'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

const BodySchema = z.object({
  state: z.enum(['allowed', 'denied', 'deferred']),
  expectedRevision: z.number().int().min(0).max(1_000_000),
  source: z.enum(['account', 'anonymous']).default('account')
}).strict().refine(body => body.state !== 'deferred' || body.source === 'account', {
  message: 'Deferral requires an account preference'
})

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const body = BodySchema.parse(await readBoundedJsonBody(event, 2048, 'Preference request is too large'))
  if (body.source === 'anonymous') {
    const createdAt = await getVerifiedAccountCreatedAt(event, userId)
    const age = createdAt ? Date.now() - Date.parse(createdAt) : Number.POSITIVE_INFINITY
    if (age < 0 || age > 168 * 60 * 60_000) {
      throw createError({ statusCode: 409, statusMessage: 'Anonymous preference could not be linked' })
    }
  }
  const consent = await updateAnalyticsConsent({ userId, ...body })
  disableCache(event)
  return { consent }
})
