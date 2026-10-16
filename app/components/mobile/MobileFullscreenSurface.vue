<!--
  Invariants:
  Covers but preserves the launching page and returns without route/page flash; nested portaled controls stay inside this ownership. Back goes through useMobileOverlayBack plus the caller's nativeBack.
  Modal semantics (role=dialog, aria-modal, trapped FocusScope): focus moves to the surface itself, never an input, so the keyboard does not open; focus returns on close.
  Layers: default z-50, raised z-70, billing z-130; sheets (100+), info tooltips (90) and confirm (160) are stacked relative to these. Content gets bottom safe-area padding only when no footer renders; footers carry the shared top rule and inset clearance.
  Header controls: a back chevron goes in #leading and then no close X renders; otherwise the close X (#close, error soft pill) sits on the right. #done replaces the whole right side (page actions such as a more menu). No placeholder spans.
  Do not mix this with MobileFullscreenModal inside one flow.
-->
<script setup lang="ts">
import type { StyleValue } from 'vue'
import { FocusScope } from 'reka-ui'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  'after:enter': []
  'after:leave': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  titleIcon?: string
  headerTone?: 'surface' | 'ledger'
  headerLayout?: 'balanced' | 'title-leading' | 'centered-actions'
  headerTitleSize?: 'default' | 'large'
  headerStyle?: StyleValue
  saveState?: 'saving' | 'saved' | 'failed' | null
  footerVisible?: boolean
  layer?: 'default' | 'raised' | 'billing'
  contentClass?: string
  nativeBack?: () => void
}>(), {
  footerVisible: true,
  headerTone: 'surface',
  headerLayout: 'balanced',
  headerTitleSize: 'default',
  saveState: null,
  layer: 'default',
  contentClass: '',
  nativeBack: undefined
})

const accessibleTitle = computed(() => props.title || 'Mobile page')
const close = () => { open.value = false }
const handleNativeBack = () => {
  if (props.nativeBack) props.nativeBack()
  else close()
}

useMobileOverlayBack(open, handleNativeBack)
useFullscreenViewportLock(open)

// Modal semantics: focus moves to the surface itself (never auto-focusing an
// input, which would raise the keyboard), stays inside it, and returns on close.
const surface = ref<HTMLElement | null>(null)
const focusSurface = (event: Event) => {
  event.preventDefault()
  surface.value?.focus({ preventScroll: true })
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:duration-0"
      enter-from-class="translate-x-3 opacity-0"
      leave-active-class="transition-[opacity,transform] duration-160 ease-in motion-reduce:duration-0"
      leave-to-class="translate-x-3 opacity-0"
      @after-enter="emit('after:enter')"
      @after-leave="emit('after:leave')"
    >
      <FocusScope v-if="open" as-child trapped loop @mount-auto-focus="focusSurface">
      <section
        ref="surface"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        class="fixed inset-0 outline-none h-dvh max-h-dvh w-full pb-[var(--native-keyboard-inset)] min-w-0 max-w-full overflow-hidden bg-[color:var(--mobile-ledger-page)] text-default"
        :class="props.layer === 'billing' ? 'z-[130]' : props.layer === 'raised' ? 'z-[70]' : 'z-[50]'"
        :aria-label="accessibleTitle"
      >
        <div class="flex h-full w-full min-h-0 min-w-0 max-w-full flex-col bg-[color:var(--mobile-ledger-page)] text-default">
          <slot name="header">
            <MobileFullscreenHeader :title="accessibleTitle" :description="props.description" :title-icon="props.titleIcon" :tone="props.headerTone" :layout="props.headerLayout" :title-size="props.headerTitleSize" :header-style="props.headerStyle">
              <template #leading>
                <slot name="leading" />
              </template>
              <template #actions>
                <slot name="done">
                  <slot v-if="!$slots.leading" name="close">
                    <UButton
                      color="error"
                      variant="soft"
                      square
                      icon="i-lucide-x"
                      class="mobile-icon-button mobile-icon-button--close"
                      aria-label="Close"
                      @click="close"
                    />
                  </slot>
                </slot>
              </template>
            </MobileFullscreenHeader>
          </slot>

          <div v-if="props.saveState" class="flex h-8 shrink-0 items-center border-b border-[color:var(--mobile-ledger-divider)] px-[var(--mobile-page-x)]">
            <MobileSavingState :state="props.saveState" inline />
          </div>

          <div class="flex w-full min-h-0 min-w-0 max-w-full flex-1 flex-col">
            <div v-if="$slots['content-header']" class="w-full min-w-0 max-w-full shrink-0">
              <slot name="content-header" />
            </div>
            <div class="relative w-full min-h-0 min-w-0 max-w-full flex-1">
              <div
                class="h-full w-full min-h-0 min-w-0 max-w-full overflow-x-clip overflow-y-auto overscroll-y-contain"
                :class="[$slots.footer && props.footerVisible ? '' : 'pb-[var(--native-safe-area-bottom)]', props.contentClass]"
              >
                <slot />
              </div>
            </div>
          </div>

          <div v-if="$slots.footer && props.footerVisible" class="mobile-surface-footer w-full min-w-0 max-w-full shrink-0 px-[var(--mobile-page-x)] py-3 pb-[max(12px,var(--native-safe-area-bottom))]">
            <slot name="footer" />
          </div>
        </div>
      </section>
      </FocusScope>
    </Transition>
  </Teleport>
</template>
