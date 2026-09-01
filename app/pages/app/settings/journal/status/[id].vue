<script setup lang="ts">
definePageMeta({ appView: 'settings' })

const route = useRoute()
const status = useJournalStatusSettings()
const haptics = useNativeHaptics()
const id = computed(() => String(route.params.id))
const isNew = computed(() => id.value === 'new')
const baseline = ref('')
const initializedId = ref<string | null>(null)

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
  if (!dirty.value || !import.meta.client) return true
  return window.confirm('Discard your unsaved status changes?')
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
useMobileOverlayBack(deleteConfirmOpen, () => { deleteConfirmOpen.value = false })

const moveOption = (index: number, direction: -1 | 1) => {
  const next = index + direction
  if (!status.draft.value || next < 0 || next >= status.draft.value.options.length) return
  status.moveDraftOption(index, next)
  void haptics.selection()
}

const dragFrom = ref<number | null>(null)
const beginPointerReorder = (index: number, event: PointerEvent) => {
  dragFrom.value = index
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
}
const finishPointerReorder = (event: PointerEvent) => {
  const from = dragFrom.value
  dragFrom.value = null
  if (from === null || !import.meta.client) return
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-option-index]')
  const to = Number(target?.dataset.optionIndex)
  if (Number.isInteger(to) && to !== from) {
    status.moveDraftOption(from, to)
    void haptics.selection()
  }
}
</script>

<template>
  <MobileScrollSurface :padded="false" class="mobile-settings-scroll-viewport">
    <MobileSettingsHeader :title="isNew ? 'New Status Group' : 'Edit Status Group'" back-to="/app/settings/journal">
      <template #actions>
        <UButton color="primary" variant="ghost" :loading="status.saving.value" :disabled="!dirty" @click="save">Save</UButton>
      </template>
    </MobileSettingsHeader>
    <div class="min-h-full flex flex-col gap-[22px] px-[var(--mobile-page-x)] pb-7 pt-4 [&_.mobile-section-label]:text-center">

      <template v-if="status.draft.value">
        <MobileRowGroup label="Group">
          <MobileSettingsField label="Name" for-id="status-group-name">
            <UInput id="status-group-name" v-model="status.draft.value.label" maxlength="40" size="lg" autocomplete="off" />
          </MobileSettingsField>
          <MobileSettingsControlRow title="Active" description="Available when recording a day">
            <USwitch v-model="status.draft.value.enabled" aria-label="Status group active" />
          </MobileSettingsControlRow>
        </MobileRowGroup>

        <section class="space-y-1.5">
          <div class="relative flex items-end justify-center">
            <p class="mobile-section-label !mb-0">Options</p>
            <span class="absolute right-0 text-[11px] text-muted">{{ status.draft.value.options.length }} of {{ status.maxOptions }}</span>
          </div>
          <div class="mobile-group">
            <div
              v-for="(option, index) in status.draft.value.options"
              :key="option.id"
              class="mobile-status-option-row grid min-h-[62px] grid-cols-[28px_auto_minmax(0,1fr)_auto_auto] items-center gap-[7px] border-b border-[var(--mobile-ledger-divider)] px-[9px] py-[7px] transition-[background,opacity] duration-150 last:border-b-0 data-[dragging=true]:bg-[color-mix(in_srgb,var(--ui-primary)_9%,var(--mobile-ledger-card))] data-[dragging=true]:opacity-80"
              :data-option-index="index"
              :data-dragging="dragFrom === index"
            >
              <button
                type="button"
                class="inline-flex min-h-10 w-7 shrink-0 touch-none items-center justify-center rounded-[7px] text-[var(--mobile-ledger-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
                :aria-label="`Drag ${option.label} to reorder`"
                @pointerdown="beginPointerReorder(index, $event)"
                @pointerup="finishPointerReorder"
                @pointercancel="dragFrom = null"
              >
                <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
              </button>
              <JournalSwatchPicker v-model="option.swatch" />
              <UInput v-model="option.label" maxlength="40" class="min-w-0 flex-1" size="md" autocomplete="off" :aria-label="`Status option ${index + 1}`" />
              <UButton color="error" variant="ghost" icon="i-lucide-x" :disabled="status.draft.value.options.length <= 2" :aria-label="`Delete ${option.label}`" @click="status.requestOptionDelete(option.id)" />
              <div class="mobile-status-option-row__keyboard grid shrink-0 grid-cols-[repeat(2,28px)] items-center [&_button]:min-h-10 [&_button]:w-6 [&_button]:justify-center [&_button]:p-0">
                <UButton color="neutral" variant="ghost" icon="i-lucide-chevron-up" size="xs" :disabled="index === 0" :aria-label="`Move ${option.label} up`" @click="moveOption(index, -1)" />
                <UButton color="neutral" variant="ghost" icon="i-lucide-chevron-down" size="xs" :disabled="index === status.draft.value.options.length - 1" :aria-label="`Move ${option.label} down`" @click="moveOption(index, 1)" />
              </div>
            </div>
            <UButton color="primary" variant="ghost" icon="i-lucide-plus" class="min-h-12 w-full justify-center rounded-none" :disabled="status.draft.value.options.length >= status.maxOptions" @click="status.addDraftOption">Add option</UButton>
          </div>
        </section>

        <UAlert v-if="status.error.value" color="error" variant="soft" :title="status.error.value" />
      </template>

      <MobileErrorState v-else title="Status group unavailable" message="It may have been removed on another device.">
        <UButton :to="destination('/app/settings/journal')" color="primary" variant="soft">Back to Journal</UButton>
      </MobileErrorState>
    </div>
  </MobileScrollSurface>

  <UModal v-model:open="deleteConfirmOpen" title="Delete status option?" description="This option is used in journal entries. Deleting it also removes those references." :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm rounded-lg' }">
    <template #footer><div class="flex w-full justify-end gap-2"><UButton color="neutral" variant="ghost" @click="status.pendingDelete.value = null">Cancel</UButton><UButton color="error" variant="solid" @click="status.confirmDelete()">Delete</UButton></div></template>
  </UModal>
</template>

<style scoped>
@media (max-width: 370px) {
  .mobile-status-option-row { grid-template-columns: 28px auto minmax(0, 1fr) auto; }
  .mobile-status-option-row__keyboard { display: none; }
}
</style>
