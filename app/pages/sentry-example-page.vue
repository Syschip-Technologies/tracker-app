<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'

definePageMeta({ layout: false, middleware: ['dev-only'] })

const sending = ref(false)
const result = ref('No canary sent.')

const sendBrowserCanary = async () => {
  sending.value = true
  const eventId = Sentry.captureException(new Error('application_error'))
  const flushed = await Sentry.getClient()?.flush(2_000)
  result.value = flushed ? `Browser canary accepted (${eventId}).` : 'Browser canary did not flush.'
  sending.value = false
}

const sendServerCanary = async () => {
  sending.value = true
  try {
    const response = await $fetch<{ eventId: string }>('/api/dev/observability/sentry-server-test', { method: 'POST' })
    result.value = `Server canary accepted (${response.eventId}).`
  } catch {
    result.value = 'Server canary failed.'
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <main class="mx-auto grid min-h-screen max-w-xl content-center gap-5 p-6">
    <h1 class="font-display text-3xl font-semibold">Sentry development canary</h1>
    <p class="text-sm leading-relaxed text-muted">This local-only page sends synthetic errors through the production sanitizer. It does not display transport URLs, envelope bodies, or provider responses.</p>
    <div class="flex flex-wrap gap-3">
      <UButton :loading="sending" @click="sendBrowserCanary">Send browser canary</UButton>
      <UButton color="neutral" variant="outline" :loading="sending" @click="sendServerCanary">Send server canary</UButton>
    </div>
    <p role="status" class="text-sm text-muted">{{ result }}</p>
  </main>
</template>
