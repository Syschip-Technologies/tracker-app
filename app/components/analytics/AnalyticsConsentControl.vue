<script setup lang="ts">
defineProps<{ mobile?: boolean }>()
const consent = useAnalyticsConsent()
const checked = computed(() => (consent.pendingChoice.value ?? consent.state.value) === 'allowed')
// A choice still syncing shows as chosen; analytics stays off until the account confirms it.
const detail = computed(() => consent.loading.value && !consent.pendingChoice.value
  ? 'Checking your account preference…'
  : checked.value ? 'Optional usage analytics is enabled.' : 'Optional analytics is off.')
const update = (value: boolean) => { void consent.setAccountConsent(value ? 'allowed' : 'denied') }
</script>

<template>
  <div v-if="mobile">
    <MobileSettingsControlRow
      title="Optional usage analytics"
      :detail="detail"
      description="Helps improve features with content-free usage data linked to a random ID. Analytics does not include entry text, habit names or uploaded media."
    >
      <USwitch :model-value="checked" :loading="consent.saving.value" :disabled="consent.loading.value" aria-label="Optional usage analytics" @update:model-value="update" />
    </MobileSettingsControlRow>
    <UAlert v-if="consent.error.value" color="error" variant="soft" :title="consent.error.value" class="m-3">
      <template v-if="consent.denialPending.value" #actions>
        <UButton color="neutral" variant="outline" size="sm" :loading="consent.saving.value" @click="update(false)">Retry save</UButton>
      </template>
    </UAlert>
  </div>
  <div v-else class="space-y-2">
    <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <div class="flex items-center gap-1.5">
        <label class="text-sm font-medium text-highlighted">Optional usage analytics</label>
        <UTooltip text="Content-free usage data, linked to a random ID, to help improve features. Analytics does not include entry text, habit names or uploaded media." :content="{ side: 'top' }">
          <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default cursor-pointer" />
        </UTooltip>
      </div>
      <div>
        <USwitch :model-value="checked" :loading="consent.saving.value" :disabled="consent.loading.value" aria-label="Optional usage analytics" @update:model-value="update" />
      </div>
    </div>
    <p v-if="consent.pendingChoice.value" class="text-xs text-muted">{{ detail }}</p>
    <UAlert v-if="consent.error.value" color="error" variant="soft" :title="consent.error.value">
      <template v-if="consent.denialPending.value" #actions>
        <UButton color="neutral" variant="outline" size="sm" :loading="consent.saving.value" @click="update(false)">Retry save</UButton>
      </template>
    </UAlert>
  </div>
</template>
