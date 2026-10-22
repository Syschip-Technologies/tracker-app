import { z } from 'zod'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit'
import { notifyExistingAccountSignup } from '~~/server/utils/email/existingAccountNotice'

const signupExistingSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320)
})

/** Called by the signup form when Supabase answers with its "address already registered" signup (no identities).
 * The answer is the same, and immediate, whether or not an account exists; the lookup and any notice run after. */
export default defineEventHandler(async (event) => {
  await enforceBurstRateLimit(event, 'public')
  const { email } = signupExistingSchema.parse(await readBoundedJsonBody(event, 4096, 'Request is too large'))
  event.waitUntil(notifyExistingAccountSignup(email))
  return { success: true }
})
