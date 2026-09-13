import { z } from 'zod'
import { requireUserId } from '~~/server/utils/auth'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'
import { getVerifiedAccountCreatedAt } from '~~/server/utils/auth'
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'
import { sanitizeAnalyticsProperties } from '~~/lib/domain/analytics'
import { initializeAnalyticsMeasurement, recordAnalyticsStoryView } from '~~/server/db/repositories/analyticsMeasurement'

const BodySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('session'),
    acquisition: z.object({ source: z.string().max(96).optional(), medium: z.string().max(96).optional(), campaign: z.string().max(96).optional() }).strict().optional()
  }).strict(),
  z.object({
    mode: z.literal('story_view'),
    source: z.literal('story'),
    occurrenceId: z.string().uuid()
  }).strict()
])

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const body = BodySchema.parse(await readBoundedJsonBody(event, 4096, 'Analytics session request is too large'))
  const verifiedSignupAt = await getVerifiedAccountCreatedAt(event, userId)
  if (body.mode === 'session') {
    const safe = sanitizeAnalyticsProperties('signup_completed', body.acquisition, analyticsPolicyFromRuntime(useRuntimeConfig(event)))
    const acquisition = {
      ...(typeof safe.source === 'string' ? { source: safe.source } : {}),
      ...(typeof safe.medium === 'string' ? { medium: safe.medium } : {}),
      ...(typeof safe.campaign === 'string' ? { campaign: safe.campaign } : {})
    }
    await initializeAnalyticsMeasurement({ userId, verifiedSignupAt, acquisition, signupHandshake: true })
    return { accepted: true }
  }
  await initializeAnalyticsMeasurement({ userId, verifiedSignupAt })
  const recorded = await recordAnalyticsStoryView(userId, body.occurrenceId, body.source)
  return { accepted: true, recorded }
})
