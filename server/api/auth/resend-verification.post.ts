import { serverSupabaseClient } from '#supabase/server'
import { z } from 'zod'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit'
import { configuredWebOrigin } from '~~/server/utils/mutationOrigin'
import { notifyExistingAccountSignup } from '~~/server/utils/email/existingAccountNotice'

const resendVerificationSchema = z.object({
  email: z.string().trim().email()
})

export default defineEventHandler(async (event) => {
  await enforceBurstRateLimit(event, 'public')
  const body = resendVerificationSchema.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'))
  const supabase = await serverSupabaseClient(event)
  const origin = configuredWebOrigin(event)
  if (!origin) throw createError({ statusCode: 503, statusMessage: 'Email verification is temporarily unavailable' })

  await supabase.auth.resend({
    type: 'signup',
    email: body.email,
    options: {
      emailRedirectTo: `${origin}/confirm?source=signup`
    }
  })

  // Account existence and provider diagnostics (including Supabase's per-address cooldown, which only unconfirmed
  // signups hit) are never reflected publicly; the client keeps its own resend timer.
  // Supabase sends nothing for an already confirmed address; its owner gets the "already have an account" notice.
  event.waitUntil(notifyExistingAccountSignup(body.email.toLowerCase()))

  return { success: true }
})
