<script setup lang="ts">
import { z } from 'zod'
import { authActionButtonBaseClass, authErrorAlertClass, authPrimaryButtonClass, authSuccessToneClass } from '~/utils/authUi'

definePageMeta({
  layout: false,
  colorMode: 'dark'
})

const supabase = useSupabaseClient()
const { email: authDraftEmail, rememberEmail } = useAuthDraft()
const { normalizeAuthError } = useAuthFlow()

const state = reactive({
  email: authDraftEmail.value
})
const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address')
})
const loading = ref(false)
const sent = ref(false)
const error = ref('')
const goToLogin = () => void navigateTo('/login')

watch(() => state.email, rememberEmail)

const runtimeConfig = useRuntimeConfig()

const sendResetLink = async () => {
  error.value = ''
  loading.value = true

  try {
    const parsed = schema.parse(state)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: `${authEmailOrigin(String(runtimeConfig.public.webOrigin || ''))}/update-password`
    })
    if (resetError) throw resetError
    sent.value = true
  } catch (value) {
    if (value instanceof z.ZodError) {
      return
    }
    error.value = normalizeAuthError(value, 'We could not send the reset email. Please try again.')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell
    title="Reset your password"
    description="Enter the email connected to your account and we’ll send you a secure reset link."
    back-label="Log in"
    :show-brand="false"
    compact
    @back="goToLogin"
  >
    <AuthCard>
      <UForm :state="state" :schema="schema" class="space-y-4" @submit="sendResetLink">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          :class="authErrorAlertClass"
        />

        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 translate-y-1"
          enter-to-class="opacity-100 translate-y-0"
        >
          <div v-if="sent" class="rounded-xl border border-[color-mix(in_srgb,var(--auth-success)_24%,var(--auth-border))] p-4" :class="authSuccessToneClass" role="status">
            <div class="flex gap-3">
              <UIcon name="i-lucide-mail-check" class="mt-0.5 size-5 shrink-0" />
              <div>
                <p class="font-semibold">Check your inbox</p>
                <p class="mt-1 text-sm leading-relaxed">
                  If an account exists for that email, a reset link is on its way.
                </p>
              </div>
            </div>
          </div>
        </Transition>

        <UFormField label="Email" name="email" class="[&_label]:font-semibold [&_label]:text-[var(--auth-text)]">
          <UInput
            v-model="state.email"
            type="email"
            autocomplete="email"
            placeholder="you@example.com"
            size="xl"
            class="w-full [&_input[data-slot=base]]:min-h-12 [&_input[data-slot=base]]:rounded-auth-control [&_input[data-slot=base]]:bg-[var(--auth-surface)] [&_input[data-slot=base]]:text-[var(--auth-text)]"
            :disabled="loading"
          />
        </UFormField>

        <UButton
          type="submit"
          block
          color="primary"
          :variant="sent ? 'outline' : 'solid'"
          size="xl"
          :loading="loading"
          :class="sent ? authActionButtonBaseClass : authPrimaryButtonClass"
        >
          {{ sent ? 'Resend link' : 'Send reset link' }}
        </UButton>
      </UForm>
    </AuthCard>

    <p class="mt-5 text-center text-sm text-[color:var(--auth-text-muted)]">
      Remembered your password?
      <UButton variant="link" color="primary" class="min-h-11 px-1" to="/login">
        Sign in
      </UButton>
    </p>
  </AuthShell>
</template>
