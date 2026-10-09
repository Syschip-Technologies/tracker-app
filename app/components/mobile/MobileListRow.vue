<!--
  Invariants:
  Pass `to` for ordinary navigation so the row renders as a Nuxt link; use button rows (MobileActionRow) for actions, selection or destructive commands. A row with `to` and `disabled` renders a disabled button, not a link.
-->
<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

const props = withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
  to?: RouteLocationRaw
  trailingIcon?: string | false
  meta?: string
  destructive?: boolean
  disabled?: boolean
  iconStyle?: 'tile' | 'plain'
}>(), {
  trailingIcon: 'i-lucide-chevron-right',
  destructive: false,
  disabled: false,
  iconStyle: 'tile'
})

const isLink = computed(() => Boolean(props.to) && !props.disabled)
const rowComponent = computed(() => isLink.value ? resolveComponent('NuxtLink') : 'button')
</script>

<template>
  <component
    :is="rowComponent"
    :to="isLink ? props.to : undefined"
    :type="isLink ? undefined : 'button'"
    class="mobile-row w-full text-left"
    :class="{ 'text-error': props.destructive }"
    :disabled="isLink ? undefined : props.disabled"
  >
    <slot name="leading">
      <span v-if="props.icon" class="mobile-row-icon" :class="props.iconStyle === 'plain' ? 'mobile-row-icon--plain' : undefined">
        <UIcon :name="props.icon" class="size-5" aria-hidden="true" />
      </span>
    </slot>
    <span class="min-w-0 flex-1">
      <span class="mobile-row-title" :class="{ 'text-error': props.destructive }">{{ props.title }}</span>
      <span v-if="props.description" class="mobile-row-description">{{ props.description }}</span>
    </span>
    <slot name="trailing">
      <span v-if="props.meta" class="shrink-0 text-[11px] text-muted">{{ props.meta }}</span>
      <UIcon v-if="props.trailingIcon" :name="props.trailingIcon" class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </slot>
  </component>
</template>
