import { serverSupabaseClient } from '#supabase/server'
import { z } from 'zod'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit'
import { configuredWebOrigin } from '~~/server/utils/mutationOrigin'

const resendVerificationSchema = z.object({
  email: z.string().trim().email()
})

export default defineEventHandler(async (event) => {
  await enforceBurstRateLimit(event, 'public')
  const body = resendVerificationSchema.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'))
  const supabase = await serverSupabaseClient(event)
  const origin = configuredWebOrigin(event)
  if (!origin) throw createError({ statusCode: 503, statusMessage: 'Email verification is temporarily unavailable' })

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: body.email,
    options: {
      emailRedirectTo: `${origin}/confirm?source=signup`
    }
  })

  // Account existence and provider diagnostics are never reflected publicly.
  if (error && Number(error.status) === 429) {
    setResponseHeader(event, 'Retry-After', '60')
  }

  return { success: true }
})
