<script setup lang="ts">
const props = withDefaults(defineProps<{
  label?: string
  icon?: string
  tone?: 'default' | 'great' | 'okay' | 'hard' | 'resurfacing'
  context?: 'default' | 'today' | 'today-journal' | 'today-resurfacing'
}>(), {
  tone: 'default',
  context: 'default'
})

const toneClass = computed(() => {
  if (props.tone === 'resurfacing') return 'mobile-ledger-card-resurfacing'
  if (props.tone !== 'default') return 'mobile-ledger-card-status'
  return undefined
})
</script>

<template>
  <section class="mobile-ledger-card" :class="[toneClass, `mobile-ledger-card--${props.context}`]" :data-tone="props.tone">
    <header v-if="props.label || $slots['start-action'] || $slots.action" class="mobile-ledger-card-header">
      <div v-if="$slots['start-action']" class="mobile-ledger-card-start-action">
        <slot name="start-action" />
      </div>
      <div v-if="props.label" class="mobile-ledger-card-label">
        <slot name="icon">
          <UIcon v-if="props.icon" :name="props.icon" class="size-4 shrink-0" aria-hidden="true" />
        </slot>
        <span class="truncate">{{ props.label }}</span>
      </div>
      <div v-if="$slots.action" class="mobile-ledger-card-action">
        <slot name="action" />
      </div>
    </header>
    <div class="mobile-ledger-card-body" :class="{ 'pt-3': !props.label && !$slots.action }">
      <slot />
    </div>
  </section>
</template>

<style src="./mobile-ledger-card.css"></style>
