<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { appIcons } from '~/utils/appIcons'
import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'
import type { DictationTarget } from '~/utils/mobileDictation'
import { deviceSpeechLocales, useMobileDictation } from '~/composables/useMobileDictation'

const props = withDefaults(defineProps<{ target: DictationTarget; inlineToolbar?: boolean }>(), { inlineToolbar: false })
const native = isCapacitorNativeRuntime()
const controller = useMobileDictation()
const haptics = useNativeHaptics()
const available = ref<boolean | null>(null)
const localMessage = ref('')
const disclosure = ref(false)
const languageOpen = ref(false)
const localeItems = ref<{ label: string; value: string }[]>([])
const transitionPending = ref(false)
let resolveTransition: ((allowed: boolean) => void) | null = null
let transitionPromise: Promise<boolean> | null = null
const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & { _dictationLanguage?: ReturnType<typeof ref<string>> }
const language = app._dictationLanguage ??= ref('device')
const mine = computed(() => controller?.state.owner === props.target.identity)
const phase = computed(() => mine.value ? controller?.state.phase ?? 'idle' : 'idle')
const active = computed(() => ['requesting_permission', 'starting', 'listening', 'settling'].includes(phase.value))
useMobileOverlayBack(active, () => { void controller?.interrupt() })
const elapsed = computed(() => {
  const seconds = Math.floor((controller?.state.elapsedMs ?? 0) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
})
const status = computed(() => {
  if (!mine.value) return localMessage.value
  if (phase.value === 'requesting_permission') return 'Checking microphone and speech recognition permission'
  if (phase.value === 'starting') return 'Starting dictation'
  if (phase.value === 'listening') return 'Listening'
  if (phase.value === 'settling') return 'Stopping dictation'
  if (phase.value === 'recovery') return controller?.state.message || 'Dictation stopped'
  return controller?.state.message ?? ''
})
const selectedLanguage = computed(() => language.value === 'device' ? deviceSpeechLocales()[0] ?? null : language.value)
const acknowledgementKey = computed(() => `mobile.dictation.disclosure.v1:${props.target.owner}`)
const acknowledged = () => {
  try { return localStorage.getItem(acknowledgementKey.value) === 'yes' } catch { return false }
}
const rememberAcknowledgement = () => {
  try { localStorage.setItem(acknowledgementKey.value, 'yes') } catch { /* device storage may be unavailable */ }
}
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
const start = async () => {
  if (!controller) return
  localMessage.value = ''
  if (controller.state.owner && controller.state.owner !== props.target.identity
    && ['requesting_permission', 'starting', 'listening', 'settling', 'recovery'].includes(controller.state.phase)) {
    void controller.start(props.target, selectedLanguage.value)
    localMessage.value = 'The microphone is already in use.'
    return
  }
  available.value = await controller.probe(true)
  if (!available.value) {
    controller.unavailableAttempt(props.target, selectedLanguage.value)
    return
  }
  if (!acknowledged()) { disclosure.value = true; return }
  if (await controller.start(props.target, selectedLanguage.value)) void haptics.selection()
  else if (controller.state.owner !== props.target.identity) localMessage.value = controller.state.blocked
    ? 'Reopen the app before dictating again.' : 'The microphone is already in use.'
}
const continueStart = () => { rememberAcknowledgement(); disclosure.value = false; void start() }
const toggle = () => {
  if (!controller) return
  if (active.value) { void controller.stop(); return }
  void start()
}
const cancel = () => { void controller?.cancel() }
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
onMounted(() => { if (native) void controller?.probe().then(value => { available.value = value }) })
onBeforeUnmount(() => {
  resolveTransition?.(false)
  resolveTransition = null
  transitionPromise = null
  controller?.disposeOwner(props.target.identity)
})
watch(() => props.target.identity, (next, previous) => { if (previous !== next) controller?.disposeOwner(previous) })
watch(languageOpen, open => { if (open) void loadLanguages() })
defineExpose({
  async beforeLeave() {
    if (transitionPromise) return transitionPromise
    if (!mine.value || !controller) return true
    if (active.value) await controller.interrupt()
    if (transitionPromise) return transitionPromise
    if (controller.state.phase !== 'recovery' || !controller.state.preview.trim()) return true
    transitionPending.value = true
    transitionPromise = new Promise<boolean>(resolve => { resolveTransition = resolve })
    return transitionPromise
  },
  handleBack() {
    if (!mine.value || !active.value) return false
    void controller?.interrupt()
    return true
  }
})
</script>

<template>
  <ClientOnly>
    <div v-if="native" :class="inlineToolbar ? 'contents' : 'min-w-0'">
      <div class="order-0 flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-1">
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
      <div v-if="disclosure" :class="inlineToolbar ? 'order-2 basis-full' : ''" class="min-w-0 rounded-lg border border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-field)] p-3 text-sm text-[color:var(--mobile-ledger-text)]">
        <p>Dictation uses your device's speech service, which may process audio online. All My Days does not store the recording.</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <UButton class="min-h-11" @click="continueStart">Continue</UButton>
          <UButton color="neutral" variant="ghost" class="min-h-11" @click="disclosure = false">Not now</UButton>
        </div>
      </div>
      <div v-if="languageOpen && !active" :class="inlineToolbar ? 'order-2 basis-full' : ''" class="min-w-0 py-2">
        <label class="text-xs font-medium text-[color:var(--mobile-ledger-muted)]">Dictation language</label>
        <USelect :model-value="language" :items="localeItems" value-key="value" label-key="label" aria-label="Dictation language" class="mt-1 w-full" @update:model-value="changeLanguage(String($event))" />
        <p class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">You can still type if your device's speech service cannot use this language.</p>
      </div>
      <div v-if="mine && active && controller?.state.preview" :class="inlineToolbar ? 'order-2 basis-full' : ''" class="min-w-0 whitespace-pre-wrap break-words px-1 py-2 text-sm text-[color:var(--mobile-ledger-text)]" aria-label="Live dictation preview">{{ controller.state.preview }}</div>
      <div v-if="mine && phase === 'recovery'" :class="inlineToolbar ? 'order-2 basis-full' : ''" class="min-w-0 py-2">
        <label class="text-xs font-medium text-[color:var(--mobile-ledger-muted)]">Dictation text</label>
        <UTextarea :model-value="controller?.state.preview" class="mt-1 w-full" autoresize aria-label="Edit dictation text" @update:model-value="controller?.editPreview(String($event ?? ''))" />
        <div v-if="!transitionPending" class="mt-2 flex flex-wrap gap-2">
          <UButton class="min-h-11" :disabled="!controller?.state.preview.trim()" @click="addPreview(false)">Add text</UButton>
          <UButton v-if="controller?.state.canAddAtEnd" color="neutral" variant="soft" class="min-h-11" @click="addPreview(true)">Add at end</UButton>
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
      <p v-if="status && !active" :class="inlineToolbar ? 'order-2 basis-full' : ''" class="break-words px-1 text-xs text-[color:var(--mobile-ledger-muted)]">{{ status }}</p>
      <span class="sr-only" aria-live="polite" aria-atomic="true">{{ status }}</span>
    </div>
  </ClientOnly>
</template>
