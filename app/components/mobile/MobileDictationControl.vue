<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { appIcons } from '~/utils/appIcons'
import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'
import type { DictationTarget } from '~/utils/mobileDictation'
import { deviceSpeechLocales, useMobileDictation } from '~/composables/useMobileDictation'
import { createDictationActivation } from '~/utils/mobileDictationActivation'

const props = withDefaults(defineProps<{ target: DictationTarget; inlineToolbar?: boolean; enabled?: boolean }>(), { inlineToolbar: false, enabled: true })
const native = isCapacitorNativeRuntime()
const controller = useMobileDictation()
const haptics = useNativeHaptics()
const localMessage = ref('')
const languageOpen = ref(false)
const localeItems = ref<{ label: string; value: string }[]>([])
const transitionPending = ref(false)
let resolveTransition: ((allowed: boolean) => void) | null = null
let transitionPromise: Promise<boolean> | null = null
let disposed = false
const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & { _dictationLanguage?: ReturnType<typeof ref<string>> }
const language = app._dictationLanguage ??= ref('device')
const selectedLanguage = computed(() => language.value === 'device' ? deviceSpeechLocales()[0] ?? null : language.value)
const acknowledgementKey = (owner: string) => `mobile.dictation.disclosure.v1:${owner}`
const activation = controller ? createDictationActivation({
  controller, target: () => props.target, language: () => selectedLanguage.value,
  acknowledged: owner => localStorage.getItem(acknowledgementKey(owner)) === 'yes',
  acknowledge: owner => localStorage.setItem(acknowledgementKey(owner), 'yes'),
  message: text => { localMessage.value = text },
  started: () => { void haptics.selection() }
}) : null
const mine = computed(() => controller?.state.owner === props.target.identity)
const phase = computed(() => mine.value ? controller?.state.phase ?? 'idle' : 'idle')
const active = computed(() => !!activation?.state.checking || ['requesting_permission', 'starting', 'listening', 'settling'].includes(phase.value))
const interrupt = async () => { activation?.invalidate(); if (mine.value) await controller?.interrupt() }
useMobileOverlayBack(active, () => { void interrupt() })
useMobileOverlayBack(transitionPending, () => transitionChoice('stay'))
const elapsed = computed(() => {
  const seconds = Math.floor((controller?.state.elapsedMs ?? 0) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
})
const status = computed(() => {
  if (activation?.state.checking) return 'Checking dictation availability'
  if (!mine.value) return localMessage.value
  if (phase.value === 'requesting_permission') return 'Checking microphone and speech recognition permission'
  if (phase.value === 'starting') return 'Starting dictation'
  if (phase.value === 'listening') return 'Listening'
  if (phase.value === 'settling') return 'Stopping dictation'
  if (phase.value === 'recovery') return controller?.state.message || 'Dictation stopped'
  return localMessage.value || controller?.state.message || ''
})
const formatLocale = (code: string) => {
  try {
    const display = new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(code)
    return display && display !== code ? `${display} (${code})` : code
  } catch { return code }
}
const loadLanguages = async () => {
  const supported = await controller?.languages() ?? []
  const fallback = deviceSpeechLocales()
  localeItems.value = [{ label: 'Device language', value: 'device' },
    ...(supported.length ? supported : fallback).map(code => ({ label: formatLocale(code), value: code }))]
}
const toggle = () => {
  if (!controller) return
  if (activation?.state.checking) { activation.invalidate(); return }
  if (active.value) { void controller.stop(); return }
  void activation?.start()
}
const cancel = () => { activation?.invalidate(); if (mine.value) void controller?.cancel() }
const discard = () => { controller?.discard() }
const addPreview = (atEnd = false) => { controller?.addPreview(atEnd) }
const transitionChoice = (choice: 'use' | 'discard' | 'stay') => {
  if (!controller || !resolveTransition) return
  const resolve = resolveTransition
  resolveTransition = null
  transitionPromise = null
  if (choice === 'use' && controller.addPreview(false) !== 'inserted') {
    transitionPending.value = false
    resolve(false)
  } else {
    if (choice === 'discard') controller.discard()
    transitionPending.value = false
    resolve(choice !== 'stay')
  }
}
const onTransitionOpenChange = (open: boolean) => { if (!open) transitionChoice('stay') }
const changeLanguage = (value: string) => { if (!active.value) language.value = value }
onMounted(() => { if (native && props.enabled) void controller?.probe() })
onBeforeUnmount(() => {
  disposed = true
  activation?.invalidate()
  resolveTransition?.(false)
  resolveTransition = null
  transitionPromise = null
  controller?.disposeOwner(props.target.identity)
})
watch(() => props.target.identity, (next, previous) => {
  if (previous === next) return
  activation?.invalidate()
  resolveTransition?.(false)
  resolveTransition = null
  transitionPromise = null
  transitionPending.value = false
  controller?.disposeOwner(previous)
}, { flush: 'sync' })
watch(languageOpen, open => { if (open) void loadLanguages() })
watch(() => props.target.revision(), () => controller?.reconcileTarget(props.target.identity))
watch(() => props.enabled, enabled => {
  if (enabled) { void controller?.probe(); return }
  activation?.invalidate()
  controller?.disposeOwner(props.target.identity)
})
defineExpose({
  async beforeLeave() {
    activation?.invalidate()
    const identity = props.target.identity
    if (transitionPromise) return transitionPromise
    if (!mine.value || !controller) return true
    if (active.value) await interrupt()
    if (disposed || props.target.identity !== identity || (controller.state.owner !== null && !mine.value)) return false
    if (transitionPromise) return transitionPromise
    if (controller.state.phase !== 'recovery' || !controller.state.preview.trim()) return true
    transitionPending.value = true
    transitionPromise = new Promise<boolean>(resolve => { resolveTransition = resolve })
    return transitionPromise
  },
  handleBack() {
    if (!active.value) return false
    void interrupt()
    return true
  }
})
</script>

<template>
  <ClientOnly>
    <div v-if="native && enabled" :class="inlineToolbar ? 'contents' : 'min-w-0'">
      <div :class="inlineToolbar ? 'sticky top-0 z-10 flex min-w-0 shrink-0 flex-wrap items-start border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)]' : ''">
      <div class="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-1">
        <UButton
          color="neutral" variant="ghost" square class="min-h-11 min-w-11"
          :icon="active ? appIcons.dictationStop : appIcons.dictationMicrophone"
          :aria-label="active ? 'Stop dictation' : 'Start dictation'"
          :disabled="phase === 'settling' || phase === 'recovery'"
          @pointerdown="props.target.rememberSelection?.()"
          @click="toggle"
        />
        <UButton v-if="active" color="neutral" variant="ghost" class="min-h-11" aria-label="Cancel dictation" @click="cancel">Cancel</UButton>
        <span v-if="active" class="text-xs font-medium text-[color:var(--mobile-ledger-muted)]">{{ status }}</span>
        <span v-if="phase === 'listening'" class="text-xs tabular-nums text-[color:var(--mobile-ledger-muted)]" aria-hidden="true">{{ elapsed }}</span>
        <UButton v-if="!active" color="neutral" variant="ghost" size="sm" class="min-h-11" aria-label="Dictation language and help" @click="languageOpen = !languageOpen">Language</UButton>
      </div>
      <slot name="toolbar" />
      </div>
      <div v-if="activation?.state.disclosure" class="min-w-0 shrink-0 rounded-lg border border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-field)] p-3 text-sm text-[color:var(--mobile-ledger-text)]">
        <p>Dictation uses your device's speech service, which may process audio online. All My Days does not store the recording.</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <UButton class="min-h-11" @click="activation?.start(true)">Continue</UButton>
          <UButton color="neutral" variant="ghost" class="min-h-11" @click="activation?.invalidate()">Not now</UButton>
        </div>
      </div>
      <div v-if="languageOpen && !active" class="min-w-0 shrink-0 py-2">
        <label class="text-xs font-medium text-[color:var(--mobile-ledger-muted)]">Dictation language</label>
        <USelect :model-value="language" :items="localeItems" value-key="value" label-key="label" aria-label="Dictation language" class="mt-1 w-full" @update:model-value="changeLanguage(String($event))" />
        <p class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">You can still type if your device's speech service cannot use this language.</p>
      </div>
      <div v-if="mine && active && controller?.state.preview" class="min-w-0 shrink-0 select-text whitespace-pre-wrap break-words px-1 py-2 text-sm text-[color:var(--mobile-ledger-text)]" aria-label="Live dictation preview">{{ controller.state.preview }}</div>
      <div v-if="mine && phase === 'recovery'" class="min-w-0 shrink-0 py-2">
        <label class="text-xs font-medium text-[color:var(--mobile-ledger-muted)]">Dictation text</label>
        <UTextarea :model-value="controller?.state.preview" class="mt-1 w-full" autoresize aria-label="Edit dictation text" @update:model-value="controller?.editPreview(String($event ?? ''))" />
        <div v-if="!transitionPending" class="mt-2 flex flex-wrap gap-2">
          <UButton class="min-h-11" :disabled="!controller?.canAddPreview()" @click="addPreview(false)">Add text</UButton>
          <UButton v-if="controller?.state.canAddAtEnd" color="neutral" variant="soft" class="min-h-11" :disabled="!controller.canAddPreview(true)" @click="addPreview(true)">Add at end</UButton>
          <UButton color="neutral" variant="ghost" class="min-h-11" @click="discard">Discard</UButton>
        </div>
      </div>
      <UModal :open="transitionPending" title="Leave with dictated text?" description="Choose what to do with the text before leaving this field." :ui="{ overlay: 'z-[160]', content: 'z-[161] w-[min(calc(100vw-2rem),22rem)] max-w-none rounded-[var(--mobile-surface-radius)]', header: 'p-4 pb-2', body: 'px-4 py-2', footer: 'p-4 pt-3' }" @update:open="onTransitionOpenChange">
        <template #footer>
          <div class="grid w-full grid-cols-2 gap-2">
            <UButton color="primary" variant="solid" block class="min-h-11 justify-center rounded-full" @click="transitionChoice('use')">Use text</UButton>
            <UButton color="neutral" variant="outline" block class="min-h-11 justify-center rounded-full" @click="transitionChoice('discard')">Discard</UButton>
            <UButton color="neutral" variant="ghost" block class="col-span-2 min-h-11 justify-center rounded-full" @click="transitionChoice('stay')">Stay</UButton>
          </div>
        </template>
      </UModal>
      <p v-if="status && !active" class="shrink-0 break-words px-1 text-xs text-[color:var(--mobile-ledger-muted)]">{{ status }}</p>
      <span class="sr-only" aria-live="polite" aria-atomic="true">{{ status }}</span>
    </div>
    <div v-else-if="inlineToolbar" class="flex min-w-0 shrink-0 border-b border-[color:var(--mobile-ledger-divider)]"><slot name="toolbar" /></div>
  </ClientOnly>
</template>
