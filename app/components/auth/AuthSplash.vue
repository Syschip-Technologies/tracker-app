<script setup lang="ts">
const props = withDefaults(defineProps<{
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{
  start: []
  signIn: []
}>()

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  const { StatusBar, Style } = await import('@capacitor/status-bar')
  await StatusBar.setStyle({ style: Style.Light }).catch(() => undefined)
})
</script>

<template>
  <Transition name="auth-splash-fade" appear>
    <div class="auth-light auth-splash native-safe-area-inset">
      <div aria-hidden="true" class="auth-splash-orb auth-splash-orb--one" />
      <div aria-hidden="true" class="auth-splash-orb auth-splash-orb--two" />

      <div class="auth-splash-brand">
        <div class="auth-splash-logo-wrap">
          <Logo class="auth-splash-logo" />
        </div>
        <h1>All My Days</h1>
        <p>Build a joyful daily record<br>in under 20 seconds</p>
      </div>

      <div v-if="props.loading" class="auth-splash-loading" role="status" aria-live="polite">
        <div aria-hidden="true" class="auth-loading-dots">
          <span /><span /><span />
        </div>
        <span>Loading your day…</span>
      </div>

      <div v-else class="auth-splash-actions">
        <UButton
          block
          color="neutral"
          variant="solid"
          size="xl"
          class="auth-splash-primary"
          @click="emit('start')"
        >
          Get Started
        </UButton>
        <p>
          Already have an account?
          <UButton color="neutral" variant="link" class="auth-splash-signin" @click="emit('signIn')">
            Sign in
          </UButton>
        </p>
      </div>
    </div>
  </Transition>
</template>
