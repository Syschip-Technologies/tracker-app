<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'
import { computed, ref } from 'vue'

definePageMeta({
  layout: false
})

const isSubmitting = ref(false)
const lastEventId = ref('')
const lastFlushResult = ref<null | boolean>(null)
const lastTriggeredAt = ref('')

const lastStatus = computed(() => {
  if (!lastTriggeredAt.value) {
    return 'No test event submitted yet.'
  }

  const flushText = lastFlushResult.value === true
    ? 'client queue flushed'
    : lastFlushResult.value === false
      ? 'client queue did not flush in time'
      : 'flush status unavailable'

  return `Last event ${lastEventId.value || 'unknown'} at ${lastTriggeredAt.value} (${flushText}).`
})

const triggerError = async () => {
  isSubmitting.value = true

  const triggeredAt = new Date()
  const marker = triggeredAt.toISOString()
  const error = new Error(`Nuxt Button Error ${marker}`)
  console.error(error)

  const eventId = Sentry.withScope((scope) => {
    scope.setLevel('error')
    scope.setTag('smoke_test', 'sentry-example-page')
    scope.setTag('smoke_env', 'preview-check')
    scope.setExtra('triggered_at', marker)
    scope.setExtra('path', window.location.pathname)
    scope.setFingerprint(['sentry-smoke-test', marker])
    return Sentry.captureException(error)
  })

  const flushed = await Sentry.flush(2000)

  lastEventId.value = eventId
  lastFlushResult.value = flushed
  lastTriggeredAt.value = marker
  isSubmitting.value = false
}
</script>

<template>
  <main class="min-h-screen bg-[var(--ui-bg)] text-[var(--ui-text)]">
    <div class="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <div class="space-y-3">
        <p class="text-sm font-medium uppercase tracking-[0.22em] text-[var(--ui-primary)]">
          Sentry verification
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Trigger a test client error
        </h1>
        <p class="text-sm leading-6 text-[var(--ui-text-muted)]">
          Use this page to confirm the Nuxt Sentry integration is active. Clicking the button throws
          a client-side error that should appear in Sentry when a DSN is configured for the current
          environment.
        </p>
      </div>

      <div class="rounded-3xl border border-[var(--ui-border)] bg-[var(--ui-bg-elevated)] p-6 shadow-sm">
        <button
          id="errorBtn"
          class="inline-flex items-center justify-center rounded-2xl bg-[var(--ui-primary)] px-5 py-3 text-sm font-semibold text-[var(--ui-bg)] transition-opacity hover:opacity-90"
          :disabled="isSubmitting"
          @click="triggerError"
        >
          {{ isSubmitting ? 'Sending…' : 'Trigger Error' }}
        </button>

        <p
          id="lastEventStatus"
          class="mt-4 text-sm leading-6 text-[var(--ui-text-muted)]"
        >
          {{ lastStatus }}
        </p>

        <p
          v-if="lastEventId"
          id="lastEventId"
          class="mt-2 break-all font-mono text-xs text-[var(--ui-text-toned)]"
        >
          Search in Sentry for event ID: {{ lastEventId }}
        </p>
      </div>
    </div>
  </main>
</template>
