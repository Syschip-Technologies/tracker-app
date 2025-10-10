export const useEmailVerificationToast = () => {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const toast = useToast()

  // No longer creating toasts automatically - handled by EmailVerificationAlert component

  const resendVerificationEmail = async () => {
    if (!user.value?.email) {
      toast.add({
        title: 'Error',
        description: 'No email address found',
        color: 'error',
        icon: 'i-lucide-x-circle',
      })
      return
    }

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.value.email,
        options: {
          emailRedirectTo: `${window.location.origin}/confirm`,
        },
      })

      if (error) throw error

      toast.add({
        title: 'Verification email sent',
        description: 'Check your email for the verification link',
        color: 'success',
        icon: 'i-lucide-check-circle',
      })
    } catch (error: any) {
      toast.add({
        title: 'Failed to resend email',
        description: error.message || 'Please try again later',
        color: 'error',
        icon: 'i-lucide-x-circle',
      })
    }
  }

  // Toast creation removed - now handled by EmailVerificationAlert component

  return {
    resendVerificationEmail,
    isEmailVerificationRequired: computed(() => !!(user.value && !user.value.email_confirmed_at))
  }
}