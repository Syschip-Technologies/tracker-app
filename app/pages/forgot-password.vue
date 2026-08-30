<script setup lang="ts">
import { z } from 'zod'

definePageMeta({
  layout: false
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

watch(() => state.email, rememberEmail)

const sendResetLink = async () => {
  error.value = ''
  loading.value = true

  try {
    const parsed = schema.parse(state)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: `${window.location.origin}/update-password`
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
    @back="navigateTo('/login')"
  >
    <AuthCard>
      <UForm :state="state" :schema="schema" class="space-y-4" @submit="sendResetLink">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          class="!rounded-xl !border !border-[color-mix(in_srgb,var(--auth-error)_24%,var(--auth-border))] !bg-[var(--auth-error-soft)] !text-[var(--auth-error)]"
        />

        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 translate-y-1"
          enter-to-class="opacity-100 translate-y-0"
        >
          <div v-if="sent" class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800" role="status">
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
            class="w-full [&_[data-slot=base]]:min-h-12 [&_[data-slot=base]]:rounded-xl [&_[data-slot=base]]:bg-[var(--auth-surface)] [&_[data-slot=base]]:text-[var(--auth-text)]"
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
          class="min-h-[3.125rem] rounded-[0.875rem] font-bold"
          :class="!sent ? 'bg-[var(--auth-primary)] text-white shadow-[0_10px_20px_-14px_rgb(37_99_235/0.7)] hover:bg-[var(--auth-primary-hover)] focus-visible:bg-[var(--auth-primary-hover)]' : ''"
        >
          {{ sent ? 'Resend link' : 'Send reset link' }}
        </UButton>
      </UForm>
    </AuthCard>

    <p class="mt-5 text-center text-sm text-[color:var(--auth-text-muted)]">
      Remembered your password?
      <UButton variant="link" color="primary" class="min-h-11 px-1" @click="navigateTo('/login')">
        Sign in
      </UButton>
    </p>
  </AuthShell>
</template>
