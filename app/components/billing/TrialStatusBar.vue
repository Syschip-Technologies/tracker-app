<!--
  Invariants:
  T0051 trial status on mobile Today, an unlabelled MobileLedgerCard in the today context, so it never carries its own
  colour. Get Pro is the solid primary button (44px effective); the close X sits in its own 44px box so the two
  targets never overlap. The days-left reminder can be closed for good on the account's mobile apps
  (useAccessState.mobileTrialNoticeVisible); the trial-ended row has no close button or icon, because it explains why
  adding and editing are blocked. Web has no Today row: the header group carries both states (owner, 2026-11-02).
  The page owns its spacing (the Today card gap). Hidden for paid Pro, while status is loading or unverified,
  and when quota enforcement is off (no trial is enforced then).
-->
<script setup lang="ts">
const access = useAccessState()
const { status } = useBilling()
const paywall = useBillingPaywall()
const visible = computed(() => Boolean(status.value?.quotaEnforcementEnabled)
  && (access.archived.value || access.mobileTrialNoticeVisible.value))
const dismissible = computed(() => !access.archived.value)

function openOffer() {
  if (access.archived.value) paywall.showArchivedOffer()
  else paywall.showPlanDetails()
}
</script>

<template>
  <MobileLedgerCard v-if="visible" context="today" class="home-dashboard-card" role="status" data-testid="trial-status">
    <div class="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 py-1.5 pl-3.5" :class="dismissible ? 'pr-1' : 'pr-3.5'">
      <p class="flex min-w-0 flex-1 basis-32 items-center gap-2 text-sm leading-snug text-[color:var(--mobile-ledger-text)]">
        <span class="min-w-0">
          <span class="font-semibold text-[color:var(--mobile-ledger-heading)]">{{ access.archived.value ? 'Free trial' : 'Free trial,' }}</span>
          {{ access.archived.value ? 'ended' : access.trialDaysLeft.value === 1 ? 'Last day' : `${access.trialDaysLeft.value} days left` }}
        </span>
      </p>
      <div class="flex shrink-0 items-center gap-1">
        <!-- 32px control, 44px effective target (the Today card header link precedent). -->
        <UButton size="sm" color="primary" variant="solid" class="relative rounded-full px-3 before:absolute before:-inset-y-1.5 before:inset-x-0" @click="openOffer">
          Get Pro
        </UButton>
        <span v-if="dismissible" class="flex size-11 shrink-0 items-center justify-center">
          <UButton
            color="neutral"
            variant="ghost"
            square
            icon="i-lucide-x"
            class="mobile-icon-button mobile-icon-button--plain"
            aria-label="Close free trial reminder"
            @click="access.dismissTrialNotice"
          />
        </span>
      </div>
    </div>
  </MobileLedgerCard>
</template>
