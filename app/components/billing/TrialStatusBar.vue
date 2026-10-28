<!--
  Invariants:
  T0051 trial status on Today, on the Today card surface (web: a .home-dashboard-card row; mobile: an unlabelled
  MobileLedgerCard in the today context), so it never carries its own colour. Get Pro is the solid primary button
  (44px effective on mobile); the mobile close X sits in its own 44px box so the two targets never overlap.
  Mobile shows the days-left reminder with a close button; closing hides it for good on the account's mobile apps
  (useAccessState.mobileTrialNoticeVisible). Web shows no reminder here (the persistent header pill carries it).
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
  && (access.archived.value || (props.mobile && access.mobileTrialNoticeVisible.value)))
const dismissible = computed(() => !access.archived.value)

function openOffer() {
  if (access.archived.value) paywall.showArchivedOffer()
  else paywall.showPlanDetails()
}
</script>

<template>
  <MobileLedgerCard v-if="visible && props.mobile" context="today" class="home-dashboard-card" role="status" data-testid="trial-status">
    <div class="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 py-1.5 pl-3.5" :class="dismissible ? 'pr-1' : 'pr-3.5'">
      <p class="flex min-w-0 flex-1 basis-32 items-center gap-2 text-sm leading-snug text-[color:var(--mobile-ledger-text)]">
        <UIcon v-if="access.archived.value" name="i-lucide-archive" class="size-4 shrink-0 text-[var(--mobile-today-accent)]" aria-hidden="true" />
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
    <UButton size="sm" color="primary" variant="solid" class="shrink-0 rounded-full px-3" @click="openOffer">
      Get Pro
    </UButton>
  </div>
</template>
