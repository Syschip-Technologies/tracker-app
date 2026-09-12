<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
definePageMeta({
  middleware: 'auth',
  appView: 'mobile-shell-preview'
})

const sheetOpen = ref(false)
const modalOpen = ref(false)
const activeFilter = ref('great')
const statusGroup = ref('mood')
const statusValue = ref('great')

const statusGroups = [
  { value: 'mood', label: 'Mood' },
  { value: 'energy', label: 'Energy' },
  { value: 'focus', label: 'Focus' },
  { value: 'sleep', label: 'Sleep' }
]

const statusOptions = [
  { value: 'great', label: 'Great' },
  { value: 'good', label: 'Good' },
  { value: 'okay', label: 'Okay' },
  { value: 'low', label: 'Low' },
  { value: 'rough', label: 'Rough' }
]
</script>

<template>
  <MobileScrollSurface :padded="false">
    <MobileBrandHeader title="Journal">
      <template #actions>
        <button type="button" class="mobile-icon-button" aria-label="Search journal">
          <UIcon name="i-lucide-search" class="size-[18px]" aria-hidden="true" />
        </button>
        <button type="button" class="mobile-icon-button" aria-label="Filter journal" @click="sheetOpen = true">
          <UIcon name="i-lucide-list-filter" class="size-[18px]" aria-hidden="true" />
        </button>
      </template>
      <template #filters>
        <button type="button" class="mobile-brand-filter" style="--mobile-filter-color: #10b981">
          <span class="mobile-brand-filter-dot" />
          All entries
        </button>
        <button type="button" class="mobile-brand-filter">
          <span class="mobile-brand-filter-dot" />
          Tagged: Work
        </button>
      </template>
    </MobileBrandHeader>

    <div class="mobile-ledger-search" role="search">
      <UIcon name="i-lucide-search" class="size-4 shrink-0" aria-hidden="true" />
      <span>Search entries...</span>
    </div>

    <div class="mobile-ledger-filter-strip px-[9px] pt-[9px]">
      <button type="button" class="mobile-ledger-filter-chip" :data-active="activeFilter === 'great'" @click="activeFilter = 'great'">
        Great <span class="mobile-ledger-filter-count">12</span>
      </button>
      <button type="button" class="mobile-ledger-filter-chip" :data-active="activeFilter === 'okay'" @click="activeFilter = 'okay'">
        <span class="size-2 rounded-full bg-orange-400" /> Okay <span class="mobile-ledger-filter-count">6</span>
      </button>
      <button type="button" class="mobile-ledger-filter-chip" :data-active="activeFilter === 'hard'" @click="activeFilter = 'hard'">
        <span class="size-2 rounded-full bg-red-500" /> Hard <span class="mobile-ledger-filter-count">2</span>
      </button>
    </div>

    <div class="mobile-ledger-flow">
      <MobileLedgerCard label="This week">
        <button type="button" class="mobile-ledger-row w-full text-left">
          <span class="mobile-ledger-status-dot bg-green-500" />
          <span class="min-w-0 flex-1">
            <span class="mobile-row-title">Wednesday, 8 Jul</span>
            <span class="mobile-row-description">Great - Ran 5km, read a chapter</span>
          </span>
          <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-faint)]" aria-hidden="true" />
        </button>
        <button type="button" class="mobile-ledger-row w-full text-left">
          <span class="mobile-ledger-status-dot bg-orange-400" />
          <span class="min-w-0 flex-1">
            <span class="mobile-row-title">Tuesday, 7 Jul</span>
            <span class="mobile-row-description">Okay - Long day at work</span>
          </span>
          <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-faint)]" aria-hidden="true" />
        </button>
        <button type="button" class="mobile-ledger-row w-full text-left">
          <span class="mobile-ledger-status-dot bg-slate-400" />
          <span class="min-w-0 flex-1">
            <span class="mobile-row-title">Monday, 6 Jul</span>
            <span class="mobile-row-description">Neutral - Started a new project</span>
          </span>
          <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-faint)]" aria-hidden="true" />
        </button>
      </MobileLedgerCard>

      <MobileLedgerCard label="Habit rows - progress fill">
        <div class="grid grid-cols-2 gap-2 max-[350px]:grid-cols-1">
          <MobileHabitProgress title="Exercise" meta="2 / 4" :progress="50" state="progress" />
          <MobileHabitProgress title="Reading" meta="Done" :progress="100" state="done" />
          <MobileHabitProgress title="Water" meta="Behind" :progress="20" state="behind" />
          <MobileHabitProgress title="Meditation" meta="-" />
        </div>
      </MobileLedgerCard>

      <MobileLedgerCard label="Status groups & chips">
        <MobileStatusPicker
          v-model:group="statusGroup"
          v-model:value="statusValue"
          :groups="statusGroups"
          :options="statusOptions"
        />
      </MobileLedgerCard>

      <MobileLedgerCard label="Journal" :icon="appIcons.journal">
        <template #action>
          <button type="button" class="min-h-11 px-1" @click="modalOpen = true">9 July</button>
        </template>
        <p class="text-base font-semibold leading-6 text-[color:var(--mobile-ledger-heading)]">Felt focused and clear-headed today</p>
        <p class="mt-1 text-[13px] text-[color:var(--mobile-ledger-muted)]">Great - 3 habits done - 1 note</p>
      </MobileLedgerCard>

      <MobileLedgerCard label="Status accent card" tone="great">
        <template #action>Mood - Great</template>
        <p class="text-sm leading-6 text-[color:var(--mobile-ledger-text)]">
          The selected mood washes the whole card with its colour, keeping the day's emotional context visible at a glance.
        </p>
      </MobileLedgerCard>

      <MobileLedgerCard label="From your journey" icon="i-ion-footsteps" tone="resurfacing">
        <template #action>
          <button type="button" class="flex size-11 items-center justify-center border-0 bg-transparent text-[color:var(--mobile-ledger-faint)] focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary/45" aria-label="Dismiss resurfaced memory">
            <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
          </button>
        </template>
        <p class="mb-2 text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">
          <span class="font-bold text-primary">1 year ago today</span> - 10 Jul 2025
        </p>
        <MobileResurfacingMedia :count="2">
          <div class="mobile-resurfacing-slide">
            <UIcon :name="appIcons.media" class="size-9" aria-hidden="true" />
          </div>
          <div class="mobile-resurfacing-slide">
            <UIcon :name="appIcons.media" class="size-9" aria-hidden="true" />
          </div>
        </MobileResurfacingMedia>
        <p class="mt-2.5 line-clamp-2 text-sm leading-6 text-[color:var(--mobile-ledger-text)]">
          Reached the top at sunrise after a long climb - one of those mornings that resets everything.
        </p>
        <button type="button" class="min-h-11 text-xs font-bold text-primary">Show more</button>
      </MobileLedgerCard>

      <MobileLedgerCard label="Loading">
        <MobileLoadingState />
      </MobileLedgerCard>

      <MobileLedgerCard label="Autosave / feedback">
        <div class="flex flex-col items-start gap-2">
          <MobileSavingState state="saving" />
          <MobileSavingState state="saved" />
          <MobileSavingState state="failed" />
        </div>
      </MobileLedgerCard>

      <MobileLedgerCard>
        <MobileEmptyState title="No entries yet" description="Tap below to log your first day." :icon="appIcons.journal">
          <UButton icon="i-lucide-plus" size="lg" @click="modalOpen = true">Log today</UButton>
        </MobileEmptyState>
      </MobileLedgerCard>

      <MobileErrorState offline title="You're offline" message="Changes saved locally, will sync when reconnected." />

      <MobileLedgerCard>
        <MobilePermissionDeniedState title="Camera access needed" description="Allow camera access to add photos to journal entries.">
          <UButton block size="lg">Open Settings</UButton>
        </MobilePermissionDeniedState>
      </MobileLedgerCard>
    </div>

    <MobileBottomSheet v-model:open="sheetOpen" title="Filter entries">
      <div class="divide-y divide-[color:var(--mobile-ledger-divider)]">
        <MobileListRow title="Great days" icon="i-lucide-check" trailing-icon="i-lucide-square-check-big" />
        <MobileListRow title="Challenging days" icon="i-lucide-circle-alert" trailing-icon="i-lucide-square" />
        <MobileListRow title="With photos" :icon="appIcons.media" trailing-icon="i-lucide-square" />
      </div>
      <template #footer>
        <UButton block size="xl" @click="sheetOpen = false">Apply filter</UButton>
      </template>
    </MobileBottomSheet>

    <MobileFullscreenModal
      v-model:open="modalOpen"
      title="New Journal Entry"
      description="Thursday, 9 July"
      save-state="saved"
    >
      <div class="mobile-ledger-flow">
        <section>
          <p class="mobile-section-label">How was today?</p>
          <MobileStatusPicker
            v-model:group="statusGroup"
            v-model:value="statusValue"
            :groups="statusGroups"
            :options="statusOptions"
          />
        </section>
        <div class="h-px bg-[color:var(--mobile-ledger-divider)]" />
        <MobileFormRow label="What happened today?">
          <UTextarea
            model-value="Went for a morning run, felt great. Finished the design review early and had time to read."
            :rows="4"
            class="w-full"
          />
        </MobileFormRow>
        <MobileActionRow title="Add photos" :icon="appIcons.media" />
      </div>
    </MobileFullscreenModal>
  </MobileScrollSurface>
</template>

<style scoped src="./mobile-shell-preview.css"></style>
