import { serverSupabaseClient } from '#supabase/server'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { email } = body

  if (!email) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Email is required'
    })
  }

  try {
    const supabase = await serverSupabaseClient(event)
    
    // Derive the origin from the actual request URL (reliable on Cloudflare/Nitro)
    const requestUrl = getRequestURL(event)
    const origin = requestUrl?.origin || 'http://localhost:3000'

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        // Keep the same experience as the initial signup: land on the
        // verification page variant with helpful instructions and OTP.
        emailRedirectTo: `${origin}/confirm?source=signup`
      }
    })

    if (error) {
      throw createError({
        statusCode: 400,
        statusMessage: error.message
      })
    }

    return { success: true, message: 'Verification email sent' }
  } catch (error: any) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message || 'Failed to resend verification email'
    })
  }
})
