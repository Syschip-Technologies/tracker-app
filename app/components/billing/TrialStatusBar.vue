<!--
  Invariants:
  T0051 trial status on Today, with one action that opens Pro details, on the Today card surface (web: a
  .home-dashboard-card row; mobile: an unlabelled MobileLedgerCard in the today context holding one tappable row),
  so it never carries its own colour.
  Mobile shows the days-left reminder with a close button; closing hides every days-left reminder for the account
  (useAccessState.trialNoticeVisible). Web shows no reminder here (the header chip carries it).
  Both show the trial-ended row, without a close button, because it explains why adding and editing are blocked.
  The page owns its spacing (the Today card gap). Hidden for paid Pro, while status is loading or unverified,
  and when quota enforcement is off (no trial is enforced then).
-->
<script setup lang="ts">
const props = defineProps<{ mobile?: boolean }>()
const access = useAccessState()
const { status } = useBilling()
const paywall = useBillingPaywall()
const visible = computed(() => Boolean(status.value?.quotaEnforcementEnabled)
  && (access.archived.value || (props.mobile && access.trialNoticeVisible.value)))
const dismissible = computed(() => !access.archived.value)

function openOffer() {
  if (access.archived.value) paywall.showArchivedOffer()
  else paywall.showPlanDetails()
}
</script>

<template>
  <MobileLedgerCard v-if="visible && props.mobile" context="today" class="home-dashboard-card" role="status" data-testid="trial-status">
    <div class="flex items-center">
      <button type="button" class="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 pl-3.5 text-left" :class="dismissible ? 'pr-1' : 'pr-3.5'" @click="openOffer">
        <UIcon :name="access.archived.value ? 'i-lucide-archive' : 'i-lucide-hourglass'" class="size-4 shrink-0 text-[var(--mobile-today-accent)]" aria-hidden="true" />
        <span class="min-w-0 flex-1 text-sm leading-snug text-[color:var(--mobile-ledger-text)]">{{ access.archived.value ? 'Your free trial has ended' : access.trialLabel.value }}</span>
        <span class="shrink-0 text-sm font-semibold text-[var(--mobile-today-accent)]">Get Pro</span>
      </button>
      <UButton
        v-if="dismissible"
        color="neutral"
        variant="ghost"
        square
        icon="i-lucide-x"
        class="mobile-icon-button mobile-icon-button--plain shrink-0"
        aria-label="Close free trial reminder"
        @click="access.dismissTrialNotice"
      />
    </div>
  </MobileLedgerCard>
  <div
    v-else-if="visible"
    class="home-dashboard-card flex items-center gap-3 rounded-card px-5 py-3 sm:px-6"
    role="status"
    data-testid="trial-status"
  >
    <p class="flex min-w-0 flex-1 items-center gap-2 text-sm text-default">
      <UIcon name="i-lucide-archive" class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span class="min-w-0">Your free trial has ended. Everything you saved is kept; get Pro to add or change things.</span>
    </p>
    <UButton size="sm" color="primary" variant="link" class="shrink-0 px-0" @click="openOffer">
      Get Pro
    </UButton>
  </div>
</template>
