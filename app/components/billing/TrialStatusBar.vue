<!--
  Invariants:
  T0051 trial status on Today (web and mobile): days left in the 7-day free trial, or that the trial ended and
  everything is kept read-only. One quiet card row with one action that opens Pro details; hidden for paid Pro,
  while status is loading or unverified, and when quota enforcement is off (no trial is enforced then).
-->
<script setup lang="ts">
const props = defineProps<{ mobile?: boolean }>()
const access = useAccessState()
const { status } = useBilling()
const paywall = useBillingPaywall()
const visible = computed(() => Boolean(status.value?.quotaEnforcementEnabled)
  && (access.archived.value || access.inTrial.value))
const message = computed(() => access.archived.value
  ? 'Your free trial has ended. Everything you saved is kept; get Pro to add or change things.'
  : `${access.trialLabel.value}. Nothing is charged automatically.`)

function openOffer() {
  if (access.archived.value) paywall.showArchivedOffer()
  else paywall.showPlanDetails()
}
</script>

<template>
  <div
    v-if="visible"
    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-card border border-default/60 bg-elevated/70 px-3.5 py-2.5"
    :class="props.mobile ? 'shadow-[var(--mobile-ledger-shadow)]' : ''"
    role="status"
    data-testid="trial-status"
  >
    <p class="flex min-w-0 items-center gap-2 text-sm text-default">
      <UIcon :name="access.archived.value ? 'i-lucide-archive' : 'i-lucide-hourglass'" class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span class="min-w-0">{{ message }}</span>
    </p>
    <UButton size="sm" color="primary" variant="link" class="shrink-0 px-0" @click="openOffer">
      Get Pro
    </UButton>
  </div>
</template>
