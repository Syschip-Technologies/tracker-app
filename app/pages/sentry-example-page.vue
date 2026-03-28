<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'

definePageMeta({
  layout: false
})

const triggerError = () => {
  const error = new Error(`Nuxt Button Error ${Date.now()}`)
  console.error(error)
  Sentry.captureException(error)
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
          @click="triggerError"
        >
          Trigger Error
        </button>
      </div>
    </div>
  </main>
</template>
