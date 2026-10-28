<!--
  Invariants:
  T0051 web trial reminder, the only web days-left reminder, as one borderless pill on the neutral bg-accented fill
  (the neutral token that stays distinct from the header in light and dark): "Free trial," (strong) with the days
  left (muted), solid primary Get Pro (opens Pro details) and, during the trial only, a close X (closing is sticky
  per account via useAccessState). Trial ended: archive icon, "Free trial ended" and Get Pro, no close, because it
  explains why adding and editing are blocked.
  AppHeader places it inline where the bar has room and as a full-width row under the bar otherwise (`row`), so it
  never collides with the centred Journal controls; the label wraps rather than truncates.
-->
<script setup lang="ts">
const props = defineProps<{ row?: boolean }>()
const access = useAccessState()
const paywall = useBillingPaywall()
const detail = computed(() => {
  if (access.archived.value) return 'ended'
  if (!access.trialNoticeVisible.value) return null
  const days = access.trialDaysLeft.value
  return days === null ? null : days === 1 ? 'Last day' : `${days} days left`
})

function openOffer() {
  if (access.archived.value) paywall.showArchivedOffer()
  else paywall.showPlanDetails()
}
</script>

<template>
  <div
    v-if="detail"
    class="flex min-h-10 max-w-full items-center gap-2 rounded-full bg-accented p-1 pl-3.5"
    role="status"
    data-testid="trial-chip"
  >
    <UIcon v-if="access.archived.value" name="i-lucide-archive" class="size-4 shrink-0 text-primary" aria-hidden="true" />
    <p class="min-w-0 text-sm leading-snug" :class="props.row ? 'flex-1' : ''">
      <span class="font-semibold text-highlighted">{{ access.archived.value ? 'Free trial' : 'Free trial,' }}</span>
      <span class="text-muted">{{ access.archived.value ? ' ended' : ` ${detail}` }}</span>
    </p>
    <UButton size="sm" color="primary" variant="solid" class="shrink-0 rounded-full px-3" @click="openOffer">
      Get Pro
    </UButton>
    <UButton
      v-if="!access.archived.value"
      size="sm"
      color="neutral"
      variant="ghost"
      square
      icon="i-lucide-x"
      class="shrink-0 rounded-full"
      aria-label="Close free trial reminder"
      @click="access.dismissTrialNotice"
    />
  </div>
</template>
