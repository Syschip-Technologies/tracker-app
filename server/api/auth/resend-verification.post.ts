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
    
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: `${getHeader(event, 'origin') || 'http://localhost:3000'}/confirm`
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