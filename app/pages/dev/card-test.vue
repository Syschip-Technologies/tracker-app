<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'

definePageMeta({ ssr: false });

const triggerError = () => {
  const error = new Error(`Nuxt Button Error ${Date.now()}`)
  console.error(error)
  Sentry.captureException(error)
}
</script>

<template>
  <div class="min-h-[60vh] flex items-center justify-center p-8">
    <UCard class="max-w-lg w-full">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-archive" class="size-5 text-muted" />
          <h2 class="text-base font-semibold">Deprecated Test Page</h2>
        </div>
      </template>
      <p class="text-sm text-muted leading-relaxed">
        The dynamic ExpandableCard dev test has been retired. This route remains as a placeholder for
        future demos. If you no longer need it, the route can be safely removed.
      </p>
      <div class="mt-6 border-t border-default pt-6">
        <p class="text-sm text-muted leading-relaxed">
          Sentry verification fallback: click this button to throw a client-side error and confirm it
          appears in Sentry for the current environment.
        </p>
        <UButton
          id="errorBtn"
          class="mt-4"
          color="error"
          @click="triggerError"
        >
          Trigger Error
        </UButton>
      </div>
    </UCard>
  </div>
</template>
