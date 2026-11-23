import { z } from 'zod'
import { getVerifiedAccountCreatedAt, requireUserId } from '~~/server/utils/auth'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit'
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'
import { parseSignupAttribution, SIGNUP_COUNT_WINDOW_MS } from '~~/lib/domain/publicFunnel'
import { recordPublicSignup } from '~~/server/db/repositories/publicFunnel'

const BodySchema = z.object({ af: z.string().max(600).optional() }).strict()

// The public signup total (lib/domain/publicFunnel.ts): the first completion the web observes for an account
// created within the window, counted once per account. The attribution is validated against the same
// allowlists the entry counter uses; the account only gates eligibility and is never stored with it.
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  if (!await enforceBurstRateLimit(event, 'account', userId, { telemetry: true })) return { counted: false }
  const body = BodySchema.parse(await readBoundedJsonBody(event, 1024, 'Signup count request is too large'))
  const createdAt = await getVerifiedAccountCreatedAt(event, userId)
  const age = createdAt ? Date.now() - Date.parse(createdAt) : Number.NaN
  if (!Number.isFinite(age) || age < 0 || age > SIGNUP_COUNT_WINDOW_MS) return { counted: false }
  const attribution = parseSignupAttribution(body.af, analyticsPolicyFromRuntime(useRuntimeConfig(event)))
  return { counted: await recordPublicSignup(userId, attribution) }
})
