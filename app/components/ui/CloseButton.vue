<!--
  Invariants:
  The one close/dismiss X; deletes and removals use their own icon (trash), never this. kind="dialog" closes a modal,
  sheet or fullscreen surface from its header; kind="inline" dismisses a card, prompt or notice.
  Web: error colour, never filled, including on hover (web-close-x), for both kinds.
  Mobile shell: dialog = error soft pill (.mobile-icon-button--close, on the right of the header; `header` tints it for
  ledger headers); inline = plain theme text with no fill (.mobile-icon-button--plain).
  `label` (required) is the accessible name. `platform` overrides the shell for components that receive it as a prop. Dark media viewers may keep a light X
  (AppPhotoSlideshowModal). Position, size and state come from the caller (class, size, disabled, loading); in a UModal
  `#close` slot pass the slot's `ui.close()` as class, since Nuxt UI positions only its own default X.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  /** Required accessible name (becomes the button's aria-label). Not named ariaLabel: vue-tsc never matches an
   * `aria-label` attribute to a prop, so a required ariaLabel would fail typecheck at every caller. */
  label: string
  kind?: 'dialog' | 'inline'
  platform?: 'web' | 'mobile'
  header?: boolean
}>(), { kind: 'dialog' })
const { useMobileShell } = useMobileShellRuntime()
const mobile = computed(() => props.platform ? props.platform === 'mobile' : useMobileShell.value)
</script>

<template>
  <UButton
    square
    icon="i-lucide-x"
    :aria-label="label"
    :color="mobile && kind === 'inline' ? 'neutral' : 'error'"
    :variant="mobile && kind === 'dialog' ? 'soft' : 'ghost'"
    :class="mobile
      ? ['mobile-icon-button', kind === 'dialog' ? 'mobile-icon-button--close' : 'mobile-icon-button--plain', header ? 'mobile-icon-button--header' : '']
      : 'web-close-x'"
  />
</template>
