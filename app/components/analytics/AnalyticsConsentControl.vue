<script setup lang="ts">
defineProps<{ mobile?: boolean }>()
const consent = useAnalyticsConsent()
const checked = computed(() => consent.state.value === 'allowed')
const detail = computed(() => consent.loading.value
  ? 'Checking your account preference…'
  : checked.value ? 'Content-free product events are allowed.' : 'Optional analytics is off.')
const update = (value: boolean) => { void consent.setAccountConsent(value ? 'allowed' : 'denied') }
</script>

<template>
  <div v-if="mobile">
    <MobileSettingsControlRow
      title="Optional usage analytics"
      :detail="detail"
      description="Share a small set of content-free product events. Session replay, automatic page tracking, and advertising profiles stay off."
    >
      <USwitch :model-value="checked" :loading="consent.saving.value" :disabled="consent.loading.value" aria-label="Optional usage analytics" @update:model-value="update" />
    </MobileSettingsControlRow>
    <UAlert v-if="consent.error.value" color="error" variant="soft" :title="consent.error.value" class="m-3">
      <template v-if="consent.denialPending.value" #actions>
        <UButton color="error" variant="outline" size="xs" :loading="consent.saving.value" @click="update(false)">Retry save</UButton>
      </template>
    </UAlert>
  </div>
  <div v-else class="space-y-3">
    <div class="grid grid-cols-1 items-center gap-2 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4">
      <div>
        <label class="text-sm font-medium">Optional usage analytics</label>
        <p class="mt-1 max-w-xl text-xs leading-relaxed text-muted">Content-free product events only. No session replay, automatic page tracking, or advertising profiles.</p>
      </div>
      <USwitch :model-value="checked" :loading="consent.saving.value" :disabled="consent.loading.value" aria-label="Optional usage analytics" @update:model-value="update" />
    </div>
    <UAlert v-if="consent.error.value" color="error" variant="soft" :title="consent.error.value">
      <template v-if="consent.denialPending.value" #actions>
        <UButton color="error" variant="outline" size="xs" :loading="consent.saving.value" @click="update(false)">Retry save</UButton>
      </template>
    </UAlert>
  </div>
</template>
