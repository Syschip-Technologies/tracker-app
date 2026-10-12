<script setup lang="ts">
definePageMeta({
  appView: 'settings',
  middleware: 'mobile-only'
})

const route = useRoute()
const status = useJournalStatusSettings()
const haptics = useNativeHaptics()
const id = computed(() => String(route.params.id))
const isNew = computed(() => id.value === 'new')
const baseline = ref('')
const initializedId = ref<string | null>(null)
const optionListEl = ref<HTMLElement | null>(null)

const destination = (path: string) => route.query.mobileShell === '1'
  ? { path, query: { mobileShell: '1' } }
  : path

const initialize = () => {
  if (initializedId.value === id.value) return
  if (isNew.value) status.createDraft()
  else status.openDraft(id.value)
  initializedId.value = id.value
  baseline.value = JSON.stringify(status.draft.value)
}

initialize()

const dirty = computed(() => JSON.stringify(status.draft.value) !== baseline.value)

onBeforeRouteLeave(() => {
  if (dirty.value && import.meta.client && !window.confirm('Discard your unsaved status changes?')) {
    return false
  }
  status.closeDraft()
  return true
})

const save = async () => {
  const saved = await status.saveDraft()
  if (!saved) return
  baseline.value = JSON.stringify(status.draft.value)
  void haptics.success()
  await navigateTo(destination('/app/settings/journal'))
}

const deleteConfirmOpen = computed({
  get: () => status.pendingDelete.value?.kind === 'option',
  set: value => { if (!value && status.pendingDelete.value?.kind === 'option') status.pendingDelete.value = null }
})
const deleteDescription = computed(() => {
  const target = status.pendingDelete.value
  if (!target || target.kind !== 'option') return 'This cannot be undone.'
  return target.used
    ? `Delete the ${target.label} option? It will also be removed from previous journal entries.`
    : `Delete the ${target.label} option? This cannot be undone.`
})
useMobileOverlayBack(deleteConfirmOpen, () => { deleteConfirmOpen.value = false })

const optionReorder = useMobileListReorder({
  items: () => status.draft.value?.options ?? [],
  setItems: (items) => {
    if (!status.draft.value) return
    status.draft.value = {
      ...status.draft.value,
      options: items.map((option, index) => ({ ...option, sortOrder: index }))
    }
  },
  itemKey: option => option.id,
  listElement: optionListEl,
  disabled: () => status.saving.value
})
</script>

<template>
  <div class="mobile-settings-page flex min-h-0 flex-col">
    <MobileSettingsHeader :title="isNew ? 'New status group' : 'Edit status group'" back-to="/app/settings/journal">
      <template #actions>
        <UButton color="primary" variant="ghost" class="min-h-11 font-bold" :loading="status.saving.value" :disabled="!dirty" @click="save">Save</UButton>
      </template>
    </MobileSettingsHeader>
    <MobileScrollSurface :padded="false" class="min-h-0 flex-1">
      <div class="flex min-h-full flex-col gap-[22px] px-[var(--mobile-page-x)] pb-7 pt-4 [&_.mobile-section-label]:text-center">

      <template v-if="status.draft.value">
        <MobileRowGroup label="Group">
          <MobileSettingsField label="Name" for-id="status-group-name">
            <UInput id="status-group-name" v-model="status.draft.value.label" maxlength="40" size="lg" autocomplete="off" />
          </MobileSettingsField>
          <MobileSettingsControlRow title="Active">
            <USwitch v-model="status.draft.value.enabled" aria-label="Status group active" />
          </MobileSettingsControlRow>
        </MobileRowGroup>

        <section class="space-y-1.5">
          <div class="relative flex items-end justify-center">
            <p class="mobile-section-label !mb-0">Options</p>
            <span class="absolute right-0 text-caption text-muted">{{ status.draft.value.options.length }} of {{ status.maxOptions }}</span>
          </div>
          <div ref="optionListEl" class="mobile-group">
            <div
              v-for="(option, index) in status.draft.value.options"
              :key="option.id"
              class="mobile-reorder-row grid min-h-[62px] grid-cols-[28px_auto_minmax(0,1fr)_28px] items-center gap-2 border-b border-[var(--mobile-ledger-divider)] px-2.5 py-2 last:border-b-0"
              :data-mobile-reorder-id="option.id"
              :data-dragging="optionReorder.activeId.value === option.id"
            >
              <button
                type="button"
                data-reorder-handle
                class="inline-flex min-h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-[color:var(--mobile-ledger-muted)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
                :aria-label="`Drag ${option.label} to reorder`"
                @pointerdown="optionReorder.start($event, option.id)"
                @keydown.up.prevent="optionReorder.move(option.id, -1)"
                @keydown.down.prevent="optionReorder.move(option.id, 1)"
              >
                <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
              </button>
              <JournalSwatchPicker v-model="option.swatch" />
              <UInput v-model="option.label" maxlength="40" class="min-w-0 flex-1" size="md" autocomplete="off" :ui="{ base: 'text-base' }" :aria-label="`Status option ${index + 1}`" />
              <UButton color="error" variant="soft" square icon="i-lucide-trash-2" class="mobile-icon-button mobile-icon-button--danger" :disabled="status.draft.value.options.length <= 2" :aria-label="`Delete ${option.label}`" @click="status.requestOptionDelete(option.id)" />
            </div>
            <UButton color="primary" variant="ghost" icon="i-lucide-plus" class="min-h-12 w-full justify-center rounded-none" :disabled="status.draft.value.options.length >= status.maxOptions" @click="status.addDraftOption">Add option</UButton>
          </div>
        </section>

        <MobileErrorState v-if="status.error.value" title="Status group not saved" :message="status.error.value" />
      </template>

      <MobileErrorState v-else title="Status group unavailable" message="It may have been removed on another device.">
        <UButton :to="destination('/app/settings/journal')" color="primary" variant="soft">Back to journal</UButton>
      </MobileErrorState>
      </div>
    </MobileScrollSurface>
    <MobileConfirmDialog v-model:open="deleteConfirmOpen" title="Delete status option?" :description="deleteDescription" @confirm="status.confirmDelete()" />
  </div>
</template>
