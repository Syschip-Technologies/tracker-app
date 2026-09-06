import { serverSupabaseClient } from '#supabase/server'
import { z } from 'zod'

const resendVerificationSchema = z.object({
  email: z.string().trim().email()
})

export default defineEventHandler(async (event) => {
  const body = await readValidatedBody(event, value => resendVerificationSchema.parse(value))
  const supabase = await serverSupabaseClient(event)
  const origin = getRequestURL(event).origin

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: body.email,
    options: {
      emailRedirectTo: `${origin}/confirm?source=signup`
    }
  })

  if (error) {
    throw createError({
      statusCode: error.status || 400,
      statusMessage: error.message
    })
  }

  return { success: true }
})
