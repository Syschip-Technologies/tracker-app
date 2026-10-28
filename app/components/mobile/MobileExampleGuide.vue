<!--
  Invariants:
  Mobile first-use guide (mirrors ExampleGuide), also the T0051 trial-ended read-only notice in the journal entry: sits immediately above a preview faithful to the real card. Left context; right action column with a centered three-quarter-height divider sized by the widest action; equal widths; Create above Hide; Hide alone when the preview already offers exploration.
  Behavior owned elsewhere: dismissal is account-level (examplesDismissed in useUserPreferences) and examples vanish once real content exists; read-only/local example data, raised editors over example details, Journal divider/squircle placement, today-following dates and Story pair dismissal live in the feature owners (MobileJournalView, MobileJournalEntryModal, MobileTodayResurfacing, MobileStory*, MobileHabitDetail, pages/app/*).
-->
<script setup lang="ts">
const props = defineProps<{
  label: string
  actionLabel?: string
  description?: string
  dismissible?: boolean
  dismissLabel?: string
  placement?: 'internal-header' | 'internal-footer' | 'attached-header' | 'standalone'
}>()

const emit = defineEmits<{ create: []; dismiss: [] }>()

const placementClass = computed(() => {
  switch (props.placement) {
    case 'internal-header':
      return 'border-b border-[color:var(--mobile-ledger-border)]'
    case 'attached-header':
      return 'rounded-t-card border border-b-0 border-[color:var(--mobile-ledger-border)]'
    case 'standalone':
      return 'rounded-card border border-[color:var(--mobile-ledger-border)] shadow-[var(--mobile-ledger-shadow)]'
    default:
      return 'border-t border-[color:var(--mobile-ledger-border)]'
  }
})
</script>

<template>
  <div
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-stretch overflow-hidden bg-[color:var(--example-helper-bg)]"
    :class="placementClass"
  >
    <div class="flex min-w-0 flex-col justify-center px-3 py-2.5">
      <p class="text-sm font-semibold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ props.label }}</p>
      <p v-if="props.description" class="mt-0.5 text-xs leading-snug text-[color:var(--mobile-ledger-muted)]">{{ props.description }}</p>
    </div>

    <div class="relative flex flex-col items-stretch justify-center gap-[0.5625rem] px-[0.5625rem] py-3">
      <span aria-hidden="true" class="pointer-events-none absolute left-0 top-1/2 h-3/4 -translate-y-1/2 border-l border-[color:var(--mobile-ledger-border)]" />
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-9 w-full justify-center whitespace-nowrap px-2.5 py-1 text-center text-xs leading-tight"
        @click="emit('create')"
      >
        <span>{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-9 w-full justify-center whitespace-nowrap px-2.5 py-1 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? `Hide ${props.label.toLowerCase()}`"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </div>
</template>
