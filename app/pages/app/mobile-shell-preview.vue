<script setup lang="ts">
definePageMeta({
  middleware: 'auth',
  appView: 'mobile-shell-preview'
})

const sheetOpen = ref(false)
const modalOpen = ref(false)
</script>

<template>
  <MobileScrollSurface class="space-y-5">
    <MobileHeaderRow title="Journal">
      <template #actions>
        <button type="button" class="mobile-icon-button" aria-label="Search">
          <UIcon name="i-lucide-search" class="size-4" aria-hidden="true" />
        </button>
        <button type="button" class="mobile-icon-button" aria-label="Filter" @click="sheetOpen = true">
          <UIcon name="i-lucide-list-filter" class="size-4" aria-hidden="true" />
        </button>
      </template>
    </MobileHeaderRow>

    <section class="space-y-2">
      <div class="flex h-11 items-center gap-2 rounded-[10px] border border-[color:var(--ui-border)] bg-[color:var(--ui-bg-muted)] px-3 text-sm text-muted">
        <UIcon name="i-lucide-search" class="size-4" aria-hidden="true" />
        <span>Search entries...</span>
      </div>
      <div class="flex gap-2">
        <button class="min-h-9 rounded-lg border border-[color:var(--ui-border)] bg-[color:var(--ui-bg-elevated)] px-3 text-xs text-muted">All</button>
        <button class="min-h-9 rounded-lg border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] px-3 text-xs font-semibold text-primary">Great</button>
        <button class="min-h-9 rounded-lg border border-[color:var(--ui-border)] bg-[color:var(--ui-bg-elevated)] px-3 text-xs text-muted">Okay</button>
      </div>
    </section>

    <MobileRowGroup label="List Row">
      <MobileListRow title="Wednesday, 8 Jul" description="Great - Ran 5km, read a chapter" icon="i-lucide-check" />
      <MobileListRow title="With badge trail" description="Unread or action count">
        <template #trailing>
          <span class="flex size-[18px] items-center justify-center rounded-full bg-primary text-[10px] font-bold text-white">3</span>
          <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" aria-hidden="true" />
        </template>
      </MobileListRow>
    </MobileRowGroup>

    <MobileRowGroup label="Form Row">
      <MobileFormRow label="Label">
        <UInput placeholder="Placeholder text" size="lg" class="w-full" />
      </MobileFormRow>
      <MobileFormRow label="Value">
        <UInput model-value="Entered value" size="lg" class="w-full" />
      </MobileFormRow>
    </MobileRowGroup>

    <MobileRowGroup label="Action Row">
      <MobileActionRow title="Add habit" icon="i-lucide-plus" />
      <MobileActionRow title="Reminder settings" icon="i-lucide-clock" meta="8:00 AM">
        <template #trailing>
          <span class="text-[11px] text-muted">8:00 AM</span>
        </template>
      </MobileActionRow>
      <MobileActionRow title="Delete" icon="i-lucide-trash-2" destructive>
        <template #trailing />
      </MobileActionRow>
    </MobileRowGroup>

    <section class="space-y-1.5">
      <p class="mobile-section-label">Card + Media Strip</p>
      <MobileMediaStrip label="Reached the top at sunrise">
        <MobileMediaCard>
          <div class="h-full w-full bg-gradient-to-br from-amber-200 via-sky-200 to-slate-300" />
        </MobileMediaCard>
        <MobileMediaCard>
          <div class="flex h-full items-center justify-center text-muted">
            <UIcon name="i-lucide-image" class="size-5" aria-hidden="true" />
          </div>
        </MobileMediaCard>
        <MobileMediaCard>
          <div class="flex h-full items-center justify-center bg-primary/10 text-xs font-bold text-primary">+5</div>
        </MobileMediaCard>
      </MobileMediaStrip>
    </section>

    <section class="space-y-3">
      <p class="mobile-section-label">State Patterns</p>
      <MobileLoadingState />
      <div class="flex flex-col items-start gap-2">
        <MobileSavingState state="saving" />
        <MobileSavingState state="saved" />
        <MobileSavingState state="failed" />
      </div>
      <MobileEmptyState title="No entries yet" description="Tap below to log your first day." icon="i-lucide-notebook-pen">
        <UButton icon="i-lucide-plus" size="sm">Log today</UButton>
      </MobileEmptyState>
      <MobileErrorState offline title="You're offline" message="Changes saved locally, will sync when reconnected." />
      <MobilePermissionDeniedState title="Camera access needed" description="Allow camera access to add photos to journal entries.">
        <UButton block size="sm">Open Settings</UButton>
      </MobilePermissionDeniedState>
    </section>

    <MobileBottomSheet v-model:open="sheetOpen" title="Filter entries">
      <div class="mobile-group">
        <MobileListRow title="Great days" icon="i-lucide-check" trailing-icon="i-lucide-check" />
        <MobileListRow title="Challenging days" icon="i-lucide-circle-alert" trailing-icon="" />
        <MobileListRow title="With photos" icon="i-lucide-image" trailing-icon="" />
      </div>
      <template #footer>
        <UButton block size="lg" @click="sheetOpen = false">Apply filter</UButton>
      </template>
    </MobileBottomSheet>

    <MobileFullscreenModal v-model:open="modalOpen" title="New Journal Entry" save-state="saved">
      <div class="mobile-page space-y-4">
        <UButton size="sm" variant="soft" icon="i-lucide-calendar">Thu, 9 July</UButton>
        <MobileRowGroup label="How was today?">
          <div class="grid grid-cols-3 gap-2 p-3">
            <UButton variant="soft">Great</UButton>
            <UButton color="neutral" variant="soft">Okay</UButton>
            <UButton color="neutral" variant="soft">Hard</UButton>
          </div>
        </MobileRowGroup>
        <MobileFormRow label="What happened today?">
          <UTextarea model-value="Went for a morning run, felt great. Finished the design review early and had time to read." autoresize class="w-full" />
        </MobileFormRow>
        <MobileActionRow title="Add photos" icon="i-lucide-image" />
      </div>
    </MobileFullscreenModal>

    <UButton block variant="soft" icon="i-lucide-maximize-2" @click="modalOpen = true">
      Open full-screen modal
    </UButton>
  </MobileScrollSurface>
</template>
