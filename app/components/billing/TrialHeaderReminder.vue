<!--
  Invariants:
  T0051 web trial reminder, the only web days-left reminder, as one borderless group on the neutral bg-accented fill
  (the neutral token that stays distinct from the header in light and dark) with web card corners (rounded-card):
  "Free trial," (strong) with the days left (muted), then a solid primary Get Pro (opens Pro details) set apart from
  the label. Persistent: no close on web (owner, 2026-10-28; the mobile Today row is the closable one). Trial ended:
  "Free trial ended", an info icon whose tooltip says saved things are kept, and Get Pro; it is the only web
  trial-ended notice (no Today row; owner, 2026-11-02).
  AppHeader places it inline where the bar has room and as a full-width row under the bar otherwise (`row`), so it
  never collides with the centred Journal controls; the label wraps rather than truncates.
-->
<script setup lang="ts">
const props = defineProps<{ row?: boolean }>()
const access = useAccessState()
const paywall = useBillingPaywall()
const endedDetail = 'Everything you saved is kept. Get Pro to add or change things.'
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
    class="flex min-h-10 max-w-full items-center gap-4 rounded-lg bg-accented px-3 py-1"
    role="status"
    data-testid="trial-chip"
  >
    <div class="flex min-w-0 items-center gap-1" :class="props.row ? 'flex-1' : ''">
      <p class="min-w-0 text-sm leading-snug">
        <span class="font-semibold text-highlighted">{{ access.archived.value ? access.archiveSubject.value : 'Free trial,' }}</span>
        <span class="text-muted">{{ access.archived.value ? ' ended' : ` ${detail}` }}</span>
      </p>
      <UTooltip v-if="access.archived.value" :text="endedDetail" :content="{ side: 'bottom' }">
        <button type="button" class="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted hover:text-default" :aria-label="endedDetail">
          <UIcon name="i-lucide-info" class="size-4" />
        </button>
      </UTooltip>
    </div>
    <UButton size="sm" color="primary" variant="solid" class="shrink-0 px-3 py-1" @click="openOffer">
      Get Pro
    </UButton>
  </div>
</template>
